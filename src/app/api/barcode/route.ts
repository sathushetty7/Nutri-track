import { NextRequest, NextResponse } from "next/server";
import { DetectedFoodItem } from "@/types/nutrition";

interface OpenFoodFactsNutriments {
  "energy-kcal_100g"?: number;
  "energy-kcal_serving"?: number;
  energy_100g?: number;
  proteins_100g?: number;
  proteins_serving?: number;
  carbohydrates_100g?: number;
  carbohydrates_serving?: number;
  fat_100g?: number;
  fat_serving?: number;
  fiber_100g?: number;
  fiber_serving?: number;
}

interface OpenFoodFactsProduct {
  product_name?: string;
  product_name_en?: string;
  brands?: string;
  serving_size?: string;
  serving_quantity?: number | string;
  image_front_small_url?: string;
  image_url?: string;
  nutriments?: OpenFoodFactsNutriments;
}

export async function GET(req: NextRequest) {
  const code = req.nextUrl.searchParams.get("code")?.trim() || "";
  const sanitized = code.replace(/[^0-9]/g, "");

  if (sanitized.length < 6 || sanitized.length > 18) {
    return NextResponse.json(
      { success: false, error: "Please enter a valid 6 to 18 digit barcode." },
      { status: 400 }
    );
  }

  try {
    const endpoint = `https://world.openfoodfacts.org/api/v2/product/${encodeURIComponent(
      sanitized
    )}.json?fields=product_name,product_name_en,brands,serving_size,serving_quantity,image_front_small_url,image_url,nutriments`;

    const res = await fetch(endpoint, {
      headers: {
        "User-Agent": "NutriTrack/1.0 (https://github.com/sathushetty7/Nutri-track)",
      },
      next: { revalidate: 3600 },
    });

    if (!res.ok) {
      return NextResponse.json(
        { success: false, error: "Open Food Facts lookup failed. Please try again." },
        { status: 502 }
      );
    }

    const data = (await res.json()) as {
      status?: number;
      product?: OpenFoodFactsProduct;
    };

    if (data.status !== 1 || !data.product) {
      return NextResponse.json(
        {
          success: false,
          error: `No packaged product found for barcode ${sanitized}. Try manual entry instead.`,
        },
        { status: 404 }
      );
    }

    const p = data.product;
    const n = p.nutriments || {};
    const rawName = p.product_name_en || p.product_name || `Packaged Product (${sanitized})`;
    const brandPrefix = p.brands ? `${p.brands.split(",")[0].trim()} ` : "";
    const fullName = rawName.toLowerCase().includes((p.brands || "").toLowerCase().split(",")[0].trim())
      ? rawName
      : `${brandPrefix}${rawName}`.trim();

    const parsedServingQty = Number(p.serving_quantity);
    const weightGrams = parsedServingQty > 0 && parsedServingQty <= 1000 ? Math.round(parsedServingQty) : 100;
    const factor = weightGrams / 100;

    const kcal100 =
      typeof n["energy-kcal_100g"] === "number"
        ? n["energy-kcal_100g"]
        : typeof n.energy_100g === "number"
          ? n.energy_100g / 4.184
          : 0;
    const prot100 = typeof n.proteins_100g === "number" ? n.proteins_100g : 0;
    const carb100 = typeof n.carbohydrates_100g === "number" ? n.carbohydrates_100g : 0;
    const fat100 = typeof n.fat_100g === "number" ? n.fat_100g : 0;
    const fiber100 = typeof n.fiber_100g === "number" ? n.fiber_100g : undefined;

    const calories =
      typeof n["energy-kcal_serving"] === "number" && parsedServingQty > 0
        ? Math.round(n["energy-kcal_serving"])
        : Math.round(kcal100 * factor);
    const protein =
      typeof n.proteins_serving === "number" && parsedServingQty > 0
        ? Math.round(n.proteins_serving * 10) / 10
        : Math.round(prot100 * factor * 10) / 10;
    const carbohydrates =
      typeof n.carbohydrates_serving === "number" && parsedServingQty > 0
        ? Math.round(n.carbohydrates_serving * 10) / 10
        : Math.round(carb100 * factor * 10) / 10;
    const fat =
      typeof n.fat_serving === "number" && parsedServingQty > 0
        ? Math.round(n.fat_serving * 10) / 10
        : Math.round(fat100 * factor * 10) / 10;
    const fiber =
      typeof n.fiber_serving === "number" && parsedServingQty > 0
        ? Math.round(n.fiber_serving * 10) / 10
        : fiber100 !== undefined
          ? Math.round(fiber100 * factor * 10) / 10
          : undefined;

    const item: DetectedFoodItem = {
      id: `barcode-${sanitized}-${Date.now()}`,
      foodName: fullName,
      quantity: 1,
      servingUnit: p.serving_size || `${weightGrams}g serving`,
      weightGrams,
      calories,
      protein,
      carbohydrates,
      fat,
      fiber,
      confidenceScore: 1,
      visualNotes: `Barcode ${sanitized} • Open Food Facts nutrition label`,
      proteinConstituents:
        protein > 0
          ? [{ ingredient: fullName, proteinGrams: protein, category: "other" }]
          : undefined,
      source: "verified_db",
    };

    return NextResponse.json({
      success: true,
      barcode: sanitized,
      imageUrl: p.image_front_small_url || p.image_url,
      item,
    });
  } catch (err: unknown) {
    const error = err as Error;
    return NextResponse.json(
      { success: false, error: error?.message || "Failed to look up barcode." },
      { status: 500 }
    );
  }
}
