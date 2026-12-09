"use client";

import { DetectedFoodItem } from "@/types/nutrition";
import { FOOD_101_NUTRITION, mapFood101PredictionToItem } from "./food101Nutrition";

export interface LocalVisionResult {
  items: DetectedFoodItem[];
  description: string;
  mealTitle: string;
  provider: string;
  model: string;
}

export interface LocalVisionProgress {
  status?: string;
  progress?: number;
  file?: string;
}

type ClassificationPrediction = {
  label: string;
  score: number;
};

type ClassifierFn = (
  image: string,
  options?: { top_k?: number }
) => Promise<ClassificationPrediction[]>;

const TRANSFORMERS_CDN_URL: string =
  "https://cdn.jsdelivr.net/npm/@huggingface/transformers@3/+esm";
const FOOD_MODEL_ID = "onnx-community/swin-finetuned-food101-ONNX";

let classifierPromise: Promise<ClassifierFn> | null = null;
const progressListeners = new Set<(info: LocalVisionProgress) => void>();

async function getFoodClassifier(
  onProgress?: (info: LocalVisionProgress) => void
): Promise<ClassifierFn> {
  if (typeof window === "undefined") {
    throw new Error("Local Food Vision AI only runs in the browser.");
  }

  if (onProgress) {
    progressListeners.add(onProgress);
  }

  if (!classifierPromise) {
    classifierPromise = (async () => {
      const transformers = await import(/* webpackIgnore: true */ TRANSFORMERS_CDN_URL);
      if (transformers?.env) {
        transformers.env.allowLocalModels = false;
      }

      const pipe = await transformers.pipeline("image-classification", FOOD_MODEL_ID, {
        dtype: "q8",
        progress_callback: (info: LocalVisionProgress) => {
          progressListeners.forEach((listener) => listener(info));
        },
      });

      return pipe as ClassifierFn;
    })().catch((err) => {
      classifierPromise = null;
      throw err;
    });
  }

  try {
    return await classifierPromise;
  } finally {
    if (onProgress) {
      progressListeners.delete(onProgress);
    }
  }
}

export async function classifyMealImageLocally(
  imageBase64: string,
  options?: {
    mode?: "live" | "photo";
    onProgress?: (info: LocalVisionProgress) => void;
  }
): Promise<LocalVisionResult> {
  const classifier = await getFoodClassifier(options?.onProgress);
  const predictions = await classifier(imageBase64, { top_k: 5 });

  if (!Array.isArray(predictions) || predictions.length === 0) {
    return {
      items: [],
      description: "No food items clearly recognized in the image.",
      mealTitle: "Scanned Meal",
      provider: "local_food_vision",
      model: "Food-101 Vision AI",
    };
  }

  const top = predictions[0];
  const minConfidence = options?.mode === "live" ? 0.14 : 0.08;

  if (top.score < minConfidence) {
    return {
      items: [],
      description: "Point the camera or frame the food clearly to identify items.",
      mealTitle: "Scanned Meal",
      provider: "local_food_vision",
      model: "Food-101 Vision AI",
    };
  }

  const selected: ClassificationPrediction[] = [top];
  const topKey = top.label.trim().toLowerCase();
  const topFamily = FOOD_101_NUTRITION[topKey]?.family;

  const second = predictions[1];
  if (second && second.score >= 0.28) {
    const secondKey = second.label.trim().toLowerCase();
    const secondFamily = FOOD_101_NUTRITION[secondKey]?.family;
    if (!topFamily || !secondFamily || topFamily !== secondFamily) {
      selected.push(second);
    }
  }

  const items = selected.map((pred, idx) =>
    mapFood101PredictionToItem(pred.label, Math.round(pred.score * 100) / 100, idx)
  );

  const primaryName = items[0]?.foodName || "Meal";
  const pct = Math.round(top.score * 100);

  return {
    items,
    description: `Identified ${items.map((i) => i.foodName).join(" & ")} (${pct}% confidence) via Built-in Vision AI`,
    mealTitle: primaryName,
    provider: "local_food_vision",
    model: "Food-101 Vision AI",
  };
}
