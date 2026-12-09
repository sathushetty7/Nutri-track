import { NextRequest, NextResponse } from "next/server";
import { findMatchingVerifiedFood, calculateNutritionFromGrams } from "@/lib/database/foodDatabase";
import { DetectedFoodItem, ProteinConstituent } from "@/types/nutrition";

interface DetectedVisionFood {
  foodName: string;
  visualNotes?: string;
  servingUnit: string;
  weightGrams: number;
  confidenceScore: number;
  calories?: number;
  protein?: number;
  carbohydrates?: number;
  fat?: number;
  fiber?: number;
  proteinConstituents?: ProteinConstituent[];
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
      : "Inspect this meal photo closely and identify every distinct food item, dish, side, topping, sauce, and beverage visible.";

  return `You are a precision nutrition computer-vision assistant.
${liveGuidance}
Be exact about what is actually in the photo (do not guess generic defaults). Break down every visible item and list the specific protein constituents inside each dish (for example: chicken strips, paneer cubes, boiled eggs, lentils/dal, mozzarella/parmesan cheese, durum wheat pasta, tofu, chickpeas, nuts/seeds) along with how many grams of protein each constituent contributes.
Return STRICT JSON ONLY (no markdown fences) matching this exact schema:
{
  "mealTitle": "Exact 2-6 word title of what is in the photo (e.g. Creamy Chicken Penne Pasta, Masala Dosa with Sambar)",
  "description": "Exact 1-2 sentence description of all visible dishes, preparation style, and primary protein sources",
  "foods": [
    {
      "foodName": "Exact recognizable name of the food item visible",
      "visualNotes": "Short note on visible ingredients/preparation (e.g. tossed with tomato sauce, grilled chicken pieces, and herbs)",
      "servingUnit": "standard portion unit such as piece, cup, katori, bowl, slice, or plate",
      "weightGrams": 220,
      "confidenceScore": 0.94,
      "calories": 380,
      "protein": 24.0,
      "carbohydrates": 42.0,
      "fat": 11.5,
      "fiber": 3.5,
      "proteinConstituents": [
        {
          "ingredient": "Specific protein-contributing ingredient (e.g. Grilled chicken breast)",
          "proteinGrams": 16.5,
          "category": "animal",
          "notes": "primary complete protein (~60g visible)"
        },
        {
          "ingredient": "Secondary protein source (e.g. Durum wheat pasta)",
          "proteinGrams": 7.5,
          "category": "grain"
        }
      ]
    }
  ]
}`;
}

function resolveEnvKey(names: string[]): string | null {
  for (const name of names) {
    const val = process.env[name]?.trim();
    if (val && val !== PLACEHOLDER_KEY && !val.startsWith("your_")) {
      return val;
    }
  }
  return null;
}

async function callOpenAICompatibleVision(options: {
  endpoint: string;
  apiKey: string;
  model: string;
  providerLabel: string;
  base64Data: string;
  mimeType: string;
  mode: "live" | "photo";
}): Promise<{
  foods: DetectedVisionFood[];
  description: string;
  mealTitle?: string;
  modelUsed: string;
  provider: string;
}> {
  const promptText = buildVisionPrompt(options.mode);
  const dataUrl = `data:${options.mimeType};base64,${options.base64Data}`;

  const response = await fetch(options.endpoint, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${options.apiKey}`,
    },
    body: JSON.stringify({
      model: options.model,
      temperature: 0.15,
      response_format: { type: "json_object" },
      messages: [
        {
          role: "user",
          content: [
            { type: "text", text: promptText },
            { type: "image_url", image_url: { url: dataUrl } },
          ],
        },
      ],
    }),
  });

  if (!response.ok) {
    let detail = `${response.status} ${response.statusText}`;
    try {
      const errJson = await response.json();
      detail = errJson?.error?.message || detail;
    } catch {
      // keep status text
    }
    throw new Error(`${options.providerLabel} Vision error: ${detail}`);
  }

  const data = await response.json();
  const content: string | undefined = data?.choices?.[0]?.message?.content;
  if (!content) {
    throw new Error(`${options.providerLabel} returned an empty response.`);
  }

  const cleanedText = content
    .trim()
    .replace(/^```json\s*/i, "")
    .replace(/^```\s*/i, "")
    .replace(/```$/i, "")
    .trim();

  const parsed = JSON.parse(cleanedText);
  return {
    foods: Array.isArray(parsed.foods) ? parsed.foods : [],
    description: parsed.description || `Identified via ${options.providerLabel} Vision`,
    mealTitle: parsed.mealTitle,
    modelUsed: options.model,
    provider: options.providerLabel,
  };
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
  const serverGeminiConfigured = Boolean(resolveGeminiKey());
  const serverGroqConfigured = Boolean(resolveEnvKey(["GROQ_API_KEY"]));
  const serverOpenAiConfigured = Boolean(resolveEnvKey(["OPENAI_API_KEY", "OPENROUTER_API_KEY"]));
  return NextResponse.json({
    configured: true,
    cloudVisionConfigured: serverGeminiConfigured || serverGroqConfigured || serverOpenAiConfigured,
    serverGeminiConfigured,
    serverGroqConfigured,
  });
}

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const { imageBase64, mimeType, mode = "photo" } = body as {
      imageBase64?: string;
      mimeType?: string;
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
    const groqKey = resolveEnvKey(["GROQ_API_KEY"]);
    const openAiKey = resolveEnvKey(["OPENAI_API_KEY"]);
    const openRouterKey = resolveEnvKey(["OPENROUTER_API_KEY"]);

    if (!geminiKey && !groqKey && !openAiKey && !openRouterKey) {
      return NextResponse.json({
        success: true,
        useLocalAI: true,
        aiConfigured: false,
        reason: "No cloud vision API key configured on server; using Built-in Food Vision AI.",
      });
    }

    let rawDetectedFoods: DetectedVisionFood[] = [];
    let providerUsed = "gemini_vision";
    let modelUsed: string | undefined;
    let analysisNotes = "";
    let mealTitle: string | undefined;
    let resolved = false;
    let lastError = "Cloud Vision AI unavailable.";

    if (geminiKey && !resolved) {
      try {
        const visionResult = await callGeminiVision(geminiKey, base64Data, geminiMimeType, mode);
        rawDetectedFoods = visionResult.foods;
        providerUsed = "gemini_vision";
        modelUsed = visionResult.modelUsed;
        analysisNotes = visionResult.description;
        mealTitle = visionResult.mealTitle;
        resolved = true;
      } catch (geminiErr: unknown) {
        const err = geminiErr as Error;
        lastError = err?.message || lastError;
        console.warn("Gemini Vision failed, trying next configured provider:", lastError);
      }
    }

    if (groqKey && !resolved) {
      try {
        const visionResult = await callOpenAICompatibleVision({
          endpoint: "https://api.groq.com/openai/v1/chat/completions",
          apiKey: groqKey,
          model: "meta-llama/llama-4-scout-17b-16e-instruct",
          providerLabel: "groq_vision",
          base64Data,
          mimeType: geminiMimeType,
          mode,
        });
        rawDetectedFoods = visionResult.foods;
        providerUsed = visionResult.provider;
        modelUsed = visionResult.modelUsed;
        analysisNotes = visionResult.description;
        mealTitle = visionResult.mealTitle;
        resolved = true;
      } catch (groqErr: unknown) {
        const err = groqErr as Error;
        lastError = err?.message || lastError;
        console.warn("Groq Vision failed, trying next configured provider:", lastError);
      }
    }

    if (openAiKey && !resolved) {
      try {
        const visionResult = await callOpenAICompatibleVision({
          endpoint: "https://api.openai.com/v1/chat/completions",
          apiKey: openAiKey,
          model: "gpt-4o-mini",
          providerLabel: "openai_vision",
          base64Data,
          mimeType: geminiMimeType,
          mode,
        });
        rawDetectedFoods = visionResult.foods;
        providerUsed = visionResult.provider;
        modelUsed = visionResult.modelUsed;
        analysisNotes = visionResult.description;
        mealTitle = visionResult.mealTitle;
        resolved = true;
      } catch (openAiErr: unknown) {
        const err = openAiErr as Error;
        lastError = err?.message || lastError;
        console.warn("OpenAI Vision failed:", lastError);
      }
    }

    if (openRouterKey && !resolved) {
      try {
        const visionResult = await callOpenAICompatibleVision({
          endpoint: "https://openrouter.ai/api/v1/chat/completions",
          apiKey: openRouterKey,
          model: "meta-llama/llama-4-scout:free",
          providerLabel: "openrouter_vision",
          base64Data,
          mimeType: geminiMimeType,
          mode,
        });
        rawDetectedFoods = visionResult.foods;
        providerUsed = visionResult.provider;
        modelUsed = visionResult.modelUsed;
        analysisNotes = visionResult.description;
        mealTitle = visionResult.mealTitle;
        resolved = true;
      } catch (orErr: unknown) {
        const err = orErr as Error;
        lastError = err?.message || lastError;
        console.warn("OpenRouter Vision failed:", lastError);
      }
    }

    if (!resolved) {
      return NextResponse.json({
        success: true,
        useLocalAI: true,
        aiConfigured: true,
        reason: lastError,
      });
    }

    // ARCHITECTURE RULE:
    // Food image -> Vision identification -> Nutrition database lookup -> Portion adjustment -> Nutrition calculation -> User review
    const timestamp = Date.now();
    const normalizeConstituents = (
      constituents: ProteinConstituent[] | undefined,
      targetProtein: number
    ): ProteinConstituent[] | undefined => {
      if (!Array.isArray(constituents) || constituents.length === 0) return undefined;
      const valid = constituents
        .filter((c) => c && typeof c.ingredient === "string" && c.ingredient.trim() !== "")
        .map((c) => ({
          ingredient: c.ingredient.trim(),
          proteinGrams: Math.max(0, Math.round((Number(c.proteinGrams) || 0) * 10) / 10),
          category: c.category,
          notes: c.notes,
        }));
      if (valid.length === 0) return undefined;
      const sum = valid.reduce((acc, c) => acc + c.proteinGrams, 0);
      if (sum > 0 && targetProtein > 0 && Math.abs(sum - targetProtein) > 1.5) {
        const scale = targetProtein / sum;
        return valid.map((c) => ({
          ...c,
          proteinGrams: Math.round(c.proteinGrams * scale * 10) / 10,
        }));
      }
      return valid;
    };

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
          visualNotes: detected.visualNotes,
          proteinConstituents: normalizeConstituents(detected.proteinConstituents, calculated.protein),
          source: "verified_db" as const,
        };
      }

      const fallbackGrams = Number(detected.weightGrams) > 0 ? Number(detected.weightGrams) : 100;
      const estProtein = Math.round((Number(detected.protein) || fallbackGrams * 0.05) * 10) / 10;
      return {
        id: `item-${timestamp}-${idx}`,
        foodName: detected.foodName,
        quantity: 1,
        servingUnit: detected.servingUnit || "portion",
        weightGrams: fallbackGrams,
        calories: Math.round(Number(detected.calories) || fallbackGrams * 1.5),
        protein: estProtein,
        carbohydrates: Math.round((Number(detected.carbohydrates) || fallbackGrams * 0.2) * 10) / 10,
        fat: Math.round((Number(detected.fat) || fallbackGrams * 0.04) * 10) / 10,
        fiber: detected.fiber !== undefined ? Math.round(Number(detected.fiber) * 10) / 10 : undefined,
        confidenceScore: detected.confidenceScore || 0.78,
        visualNotes: detected.visualNotes,
        proteinConstituents: normalizeConstituents(detected.proteinConstituents, estProtein),
        source: "ai_estimate" as const,
      };
    });

    const totalCalories = finalItems.reduce((acc, curr) => acc + curr.calories, 0);
    const totalProtein = Math.round(finalItems.reduce((acc, curr) => acc + curr.protein, 0) * 10) / 10;
    const totalCarbs = Math.round(finalItems.reduce((acc, curr) => acc + curr.carbohydrates, 0) * 10) / 10;
    const totalFat = Math.round(finalItems.reduce((acc, curr) => acc + curr.fat, 0) * 10) / 10;

    return NextResponse.json({
      success: true,
      useLocalAI: false,
      aiConfigured: true,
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
