import { NextRequest, NextResponse } from "next/server";
import { findMatchingVerifiedFood, calculateNutritionFromGrams } from "@/lib/database/foodDatabase";
import { DetectedFoodItem } from "@/types/nutrition";

interface DetectedVisionFood {
  foodName: string;
  servingUnit: string;
  weightGrams: number;
  confidenceScore: number;
  calories?: number;
  protein?: number;
  carbohydrates?: number;
  fat?: number;
  fiber?: number;
}

const PLACEHOLDER_KEY = "your_gemini_api_key_here";
const PREFERRED_GEMINI_MODELS = [
  "gemini-flash-latest",
  "gemini-3.8-flash",
  "gemini-3.6-flash",
  "gemini-3.5-flash-lite",
  "gemini-flash-lite-latest",
] as const;

function resolveGeminiKey(): string | null {
  const candidates = [
    process.env.GEMINI_API_KEY,
    process.env.GOOGLE_API_KEY,
    process.env.GOOGLE_GENERATIVE_AI_API_KEY,
  ];
  for (const raw of candidates) {
    const trimmed = raw?.trim();
    if (trimmed && trimmed !== PLACEHOLDER_KEY) {
      return trimmed;
    }
  }
  return null;
}

function buildVisionPrompt(mode: "live" | "photo"): string {
  const liveGuidance =
    mode === "live"
      ? "This is a live camera frame. If no food or beverage is clearly visible in the frame, return an empty foods array [] and set description to 'Point the camera clearly at your meal to identify items.'"
      : "Inspect this meal photo closely and identify all distinct food items, dishes, sides, and beverages visible.";

  return `You are a precision nutrition computer-vision assistant.
${liveGuidance}
Identify each visible food item accurately (including Indian, regional, and global dishes, fruits, snacks, and drinks).
Estimate realistic serving unit, weight in grams, and nutritional macros per serving.
Return STRICT JSON ONLY (no markdown fences) matching this exact schema:
{
  "mealTitle": "Short 2-5 word meal title (e.g. Masala Dosa & Sambar, Grilled Chicken Bowl)",
  "description": "Short 1-sentence description of what is visible on the plate",
  "foods": [
    {
      "foodName": "Common recognizable name (e.g. Chapati / Roti, Steamed White Rice, Yellow Dal Tadka, Boiled Egg, Apple)",
      "servingUnit": "standard portion unit such as piece, cup, katori, bowl, slice, or plate",
      "weightGrams": 150,
      "confidenceScore": 0.92,
      "calories": 195,
      "protein": 5.2,
      "carbohydrates": 32.0,
      "fat": 4.5,
      "fiber": 2.4
    }
  ]
}`;
}

function scoreGeminiModel(name: string): number {
  let score = 0;
  if (name === "gemini-flash-latest") score += 1000;
  if (name.includes("flash")) score += 500;
  if (!name.includes("lite")) score += 100;
  if (!name.includes("preview") && !name.includes("exp")) score += 50;
  const verMatch = name.match(/gemini-(\d+)(?:\.(\d+))?/);
  if (verMatch) {
    score += Number(verMatch[1]) * 20 + Number(verMatch[2] || 0) * 2;
  }
  return score;
}

async function discoverAvailableFlashModels(
  apiKey: string,
  excludeModels: Set<string>
): Promise<string[]> {
  try {
    const res = await fetch("https://generativelanguage.googleapis.com/v1beta/models?pageSize=100", {
      headers: { "x-goog-api-key": apiKey },
    });
    if (!res.ok) return [];
    const data = await res.json();
    const models: Array<{ name?: string; supportedGenerationMethods?: string[] }> = Array.isArray(data?.models)
      ? data.models
      : [];

    return models
      .filter((m) => {
        const shortName = (m.name || "").replace(/^models\//, "");
        const methods = m.supportedGenerationMethods || [];
        return (
          methods.includes("generateContent") &&
          shortName.startsWith("gemini-") &&
          shortName.includes("flash") &&
          !shortName.includes("omni") &&
          !shortName.includes("tts") &&
          !shortName.includes("image") &&
          !shortName.includes("audio") &&
          !shortName.includes("embedding") &&
          !shortName.includes("robotics") &&
          !shortName.includes("computer-use") &&
          !excludeModels.has(shortName)
        );
      })
      .map((m) => (m.name || "").replace(/^models\//, ""))
      .sort((a, b) => scoreGeminiModel(b) - scoreGeminiModel(a));
  } catch {
    return [];
  }
}

async function invokeGeminiGenerateContent(
  apiKey: string,
  model: string,
  promptText: string,
  base64Data: string,
  mimeType: string
) {
  const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
    model
  )}:generateContent`;

  return fetch(endpoint, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "x-goog-api-key": apiKey,
    },
    body: JSON.stringify({
      contents: [
        {
          parts: [
            { text: promptText },
            {
              inlineData: {
                mimeType,
                data: base64Data,
              },
            },
          ],
        },
      ],
      generationConfig: {
        responseMimeType: "application/json",
        temperature: 0.15,
      },
    }),
  });
}

async function callGeminiVision(
  apiKey: string,
  base64Data: string,
  mimeType: string,
  mode: "live" | "photo"
): Promise<{
  foods: DetectedVisionFood[];
  description: string;
  mealTitle?: string;
  modelUsed: string;
}> {
  const promptText = buildVisionPrompt(mode);
  let lastErrorMessage = "Gemini Vision request failed.";
  const triedModels = new Set<string>();
  const modelQueue: string[] = [...PREFERRED_GEMINI_MODELS];
  let didDiscover = false;

  for (let i = 0; i < modelQueue.length; i++) {
    const model = modelQueue[i];
    if (triedModels.has(model)) continue;
    triedModels.add(model);

    const response = await invokeGeminiGenerateContent(
      apiKey,
      model,
      promptText,
      base64Data,
      mimeType
    );

    if (!response.ok) {
      let errDetail = `${response.status} ${response.statusText}`;
      try {
        const errJson = await response.json();
        errDetail = errJson?.error?.message || errDetail;
      } catch {
        // keep status text
      }
      lastErrorMessage = errDetail;
      console.warn(`[analyze-meal] Model ${model} failed (${response.status}): ${errDetail}`);

      const isInvalidApiKey =
        response.status === 401 ||
        response.status === 403 ||
        /api key not valid|permission denied/i.test(errDetail);

      if (isInvalidApiKey) {
        throw new Error(errDetail);
      }

      if (!didDiscover) {
        didDiscover = true;
        const discovered = await discoverAvailableFlashModels(apiKey, triedModels);
        for (const candidate of discovered) {
          if (!triedModels.has(candidate) && !modelQueue.includes(candidate)) {
            modelQueue.push(candidate);
          }
        }
      }
      continue;
    }

    const apiData = await response.json();
    const parts: Array<{ text?: string; thought?: boolean }> =
      apiData?.candidates?.[0]?.content?.parts || [];
    const candidateText =
      parts.find((p) => !p.thought && typeof p.text === "string")?.text ||
      parts.find((p) => typeof p.text === "string")?.text;

    if (!candidateText) {
      lastErrorMessage = "Gemini returned an empty vision response.";
      continue;
    }

    const cleanedText = candidateText
      .trim()
      .replace(/^```json\s*/i, "")
      .replace(/^```\s*/i, "")
      .replace(/```$/i, "")
      .trim();

    const parsed = JSON.parse(cleanedText);
    const foods = Array.isArray(parsed.foods) ? parsed.foods : [];
    return {
      foods,
      description: parsed.description || "Identified via Gemini Live Vision",
      mealTitle: parsed.mealTitle,
      modelUsed: model,
    };
  }

  throw new Error(lastErrorMessage);
}

export async function GET() {
  const configured = Boolean(resolveGeminiKey());
  return NextResponse.json({
    configured,
  });
}

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const { imageBase64, mimeType, fileName, mode = "photo" } = body as {
      imageBase64?: string;
      mimeType?: string;
      fileName?: string;
      mode?: "live" | "photo";
    };

    if (!imageBase64) {
      return NextResponse.json(
        { success: false, error: "No image payload received. Please upload or capture an image." },
        { status: 400 }
      );
    }

    // Validate size (base64 string length check roughly ~10MB max)
    if (imageBase64.length > 14 * 1024 * 1024) {
      return NextResponse.json(
        { success: false, error: "Image file exceeds maximum allowable size (10MB). Please choose a smaller photo." },
        { status: 413 }
      );
    }

    // Clean base64 string
    const base64Data = imageBase64.includes(",") ? imageBase64.split(",")[1] : imageBase64;
    const cleanMimeType = (mimeType || "image/jpeg").toLowerCase();

    const allowedMimeTypes = ["image/jpeg", "image/png", "image/webp", "image/heic", "image/jpg"];
    if (!allowedMimeTypes.includes(cleanMimeType)) {
      return NextResponse.json(
        { success: false, error: `Unsupported image format (${cleanMimeType}). Please upload a JPG, PNG, or WebP photo.` },
        { status: 415 }
      );
    }

    const geminiMimeType = cleanMimeType === "image/jpg" ? "image/jpeg" : cleanMimeType;
    const geminiKey = resolveGeminiKey();

    let rawDetectedFoods: DetectedVisionFood[] = [];
    let providerUsed = "calibrated_heuristic";
    let modelUsed: string | undefined;
    let analysisNotes = "";
    let mealTitle: string | undefined;
    let aiConfigured = false;

    if (geminiKey) {
      aiConfigured = true;
      try {
        const visionResult = await callGeminiVision(geminiKey, base64Data, geminiMimeType, mode);
        rawDetectedFoods = visionResult.foods;
        providerUsed = "gemini_vision";
        modelUsed = visionResult.modelUsed;
        analysisNotes = visionResult.description;
        mealTitle = visionResult.mealTitle;
      } catch (geminiErr: unknown) {
        const err = geminiErr as Error;
        console.error("Gemini Vision API error:", err);
        return NextResponse.json(
          {
            success: false,
            code: "GEMINI_API_ERROR",
            aiConfigured: true,
            error: err?.message || "Gemini Vision failed to analyze the image. Please check your API key and retry.",
          },
          { status: 502 }
        );
      }
    } else if (mode === "live") {
      return NextResponse.json(
        {
          success: false,
          code: "MISSING_API_KEY",
          aiConfigured: false,
          error: "Live AI is not configured on the server yet. Set GEMINI_API_KEY in your server environment variables.",
        },
        { status: 503 }
      );
    } else {
      // Static photo demo fallback when no GEMINI_API_KEY is set
      providerUsed = "calibrated_heuristic";
      analysisNotes =
        "Demo heuristic mode (connect a Gemini API key for real pixel-level photo identification).";

      const lowerName = (fileName || "").toLowerCase();

      if (lowerName.includes("dosa") || lowerName.includes("idli")) {
        rawDetectedFoods = [
          { foodName: "Steamed Idli", servingUnit: "piece (medium)", weightGrams: 90, confidenceScore: 0.94 },
          { foodName: "Vegetable Sambar", servingUnit: "katori / bowl", weightGrams: 180, confidenceScore: 0.92 },
          { foodName: "Fresh Coconut Chutney", servingUnit: "tbsp", weightGrams: 40, confidenceScore: 0.89 },
        ];
      } else if (lowerName.includes("salad") || lowerName.includes("fruit") || lowerName.includes("oat")) {
        rawDetectedFoods = [
          { foodName: "Rolled Oatmeal with Milk", servingUnit: "bowl", weightGrams: 200, confidenceScore: 0.95 },
          { foodName: "Fresh Banana (Medium)", servingUnit: "piece", weightGrams: 118, confidenceScore: 0.92 },
          { foodName: "Fresh Apple (Medium)", servingUnit: "piece", weightGrams: 150, confidenceScore: 0.88 },
        ];
      } else if (lowerName.includes("chicken") || lowerName.includes("egg") || lowerName.includes("protein")) {
        rawDetectedFoods = [
          { foodName: "Grilled Chicken Breast (Skinless)", servingUnit: "piece", weightGrams: 140, confidenceScore: 0.93 },
          { foodName: "Steamed White Rice", servingUnit: "cup", weightGrams: 150, confidenceScore: 0.95 },
          { foodName: "Kachumber / Green Salad", servingUnit: "plate", weightGrams: 100, confidenceScore: 0.87 },
        ];
      } else {
        rawDetectedFoods = [
          { foodName: "Chapati / Roti", servingUnit: "piece (medium)", weightGrams: 70, confidenceScore: 0.96 },
          { foodName: "Yellow Dal Tadka / Fry", servingUnit: "katori / bowl", weightGrams: 150, confidenceScore: 0.92 },
          { foodName: "Palak Paneer", servingUnit: "katori / bowl", weightGrams: 160, confidenceScore: 0.88 },
          { foodName: "Cucumber Raita", servingUnit: "katori", weightGrams: 120, confidenceScore: 0.90 },
        ];
      }
    }

    // ARCHITECTURE RULE:
    // Food image -> Vision identification -> Nutrition database lookup -> Portion adjustment -> Nutrition calculation -> User review
    const timestamp = Date.now();
    const finalItems: DetectedFoodItem[] = rawDetectedFoods.map((detected, idx) => {
      const verifiedMatch = findMatchingVerifiedFood(detected.foodName);

      if (verifiedMatch) {
        const grams = Number(detected.weightGrams) > 0 ? Number(detected.weightGrams) : verifiedMatch.gramsPerUnit || 100;
        const calculated = calculateNutritionFromGrams(verifiedMatch, grams);

        return {
          id: `item-${timestamp}-${idx}`,
          foodName: verifiedMatch.name,
          matchedFoodId: verifiedMatch.id,
          quantity: Math.max(0.5, Math.round((grams / verifiedMatch.gramsPerUnit) * 10) / 10),
          servingUnit: verifiedMatch.defaultUnit,
          weightGrams: grams,
          calories: calculated.calories,
          protein: calculated.protein,
          carbohydrates: calculated.carbs,
          fat: calculated.fat,
          fiber: calculated.fiber,
          confidenceScore: detected.confidenceScore || 0.9,
          source: "verified_db" as const,
        };
      }

      const fallbackGrams = Number(detected.weightGrams) > 0 ? Number(detected.weightGrams) : 100;
      return {
        id: `item-${timestamp}-${idx}`,
        foodName: detected.foodName,
        quantity: 1,
        servingUnit: detected.servingUnit || "portion",
        weightGrams: fallbackGrams,
        calories: Math.round(Number(detected.calories) || fallbackGrams * 1.5),
        protein: Math.round((Number(detected.protein) || fallbackGrams * 0.05) * 10) / 10,
        carbohydrates: Math.round((Number(detected.carbohydrates) || fallbackGrams * 0.2) * 10) / 10,
        fat: Math.round((Number(detected.fat) || fallbackGrams * 0.04) * 10) / 10,
        fiber: detected.fiber !== undefined ? Math.round(Number(detected.fiber) * 10) / 10 : undefined,
        confidenceScore: detected.confidenceScore || 0.78,
        source: "ai_estimate" as const,
      };
    });

    const totalCalories = finalItems.reduce((acc, curr) => acc + curr.calories, 0);
    const totalProtein = Math.round(finalItems.reduce((acc, curr) => acc + curr.protein, 0) * 10) / 10;
    const totalCarbs = Math.round(finalItems.reduce((acc, curr) => acc + curr.carbohydrates, 0) * 10) / 10;
    const totalFat = Math.round(finalItems.reduce((acc, curr) => acc + curr.fat, 0) * 10) / 10;

    return NextResponse.json({
      success: true,
      aiConfigured,
      provider: providerUsed,
      model: modelUsed,
      mealTitle,
      description: analysisNotes,
      disclaimer:
        "Nutrition estimates are calculated from standard nutritional reference tables and computer vision heuristics. They are not medical advice and require user review.",
      items: finalItems,
      summary: {
        totalCalories,
        totalProtein,
        totalCarbs,
        totalFat,
      },
    });
  } catch (error: unknown) {
    const err = error as Error;
    console.error("Meal Analysis Server Error:", err);
    return NextResponse.json(
      { success: false, error: err?.message || "Failed to analyze meal image. Please try again." },
      { status: 500 }
    );
  }
}
