import { DietaryPreference, MealType, Recipe } from "@/types/nutrition";
import { CURATED_RECIPES } from "@/lib/database/recipesCatalog";
import { matchRecipesWithIngredients } from "@/lib/services/recipeMatcher";
import { formatLocalDateString, shiftLocalDate } from "@/lib/utils";

export type MealPlanMap = Record<string, Partial<Record<MealType, string>>>;

export interface GroceryItem {
  key: string;
  name: string;
  quantityText: string;
  recipeCount: number;
}

const PLANNER_STORAGE_PREFIX = "nutritrack_meal_plan_v1";

function getStorageKey(userId: string): string {
  return `${PLANNER_STORAGE_PREFIX}_${userId}`;
}

export function getUpcomingWeekDates(startDate: string = formatLocalDateString()): string[] {
  return Array.from({ length: 7 }, (_, i) => shiftLocalDate(startDate, i));
}

export function getMealPlan(userId: string): MealPlanMap {
  if (typeof window === "undefined") return {};
  try {
    const raw = localStorage.getItem(getStorageKey(userId));
    return raw ? (JSON.parse(raw) as MealPlanMap) : {};
  } catch {
    return {};
  }
}

export function saveMealPlan(userId: string, plan: MealPlanMap): void {
  if (typeof window === "undefined") return;
  try {
    localStorage.setItem(getStorageKey(userId), JSON.stringify(plan));
  } catch {
    // Ignore storage quota errors
  }
}

export function assignPlannedRecipe(
  userId: string,
  date: string,
  mealType: MealType,
  recipeId: string | null
): MealPlanMap {
  const current = getMealPlan(userId);
  const dayPlan = { ...(current[date] || {}) };
  if (recipeId) {
    dayPlan[mealType] = recipeId;
  } else {
    delete dayPlan[mealType];
  }
  const updated: MealPlanMap = {
    ...current,
    [date]: dayPlan,
  };
  saveMealPlan(userId, updated);
  return updated;
}

export function autoGenerateWeekPlan(
  userId: string,
  dates: string[],
  dietaryPreference?: DietaryPreference,
  allergies: string[] = []
): MealPlanMap {
  const safeCatalog = matchRecipesWithIngredients(
    [],
    { dietaryPreference, userAllergies: allergies },
    CURATED_RECIPES
  ).map((m) => m.recipe);

  const pool = safeCatalog.length > 0 ? safeCatalog : CURATED_RECIPES;
  const highProtein = pool.filter((r) => r.proteinPerServing >= 14);
  const quickPool = pool.filter((r) => r.prepTimeMinutes + r.cookTimeMinutes <= 25);

  const current = getMealPlan(userId);
  const updated: MealPlanMap = { ...current };

  const mealSlots: MealType[] = ["breakfast", "lunch", "dinner", "snack"];

  dates.forEach((date, dayIdx) => {
    const dayPlan: Partial<Record<MealType, string>> = {};
    mealSlots.forEach((slot, slotIdx) => {
      const sourcePool =
        slot === "breakfast" || slot === "snack"
          ? quickPool.length > 0
            ? quickPool
            : pool
          : highProtein.length > 0
            ? highProtein
            : pool;

      const pick = sourcePool[(dayIdx * 3 + slotIdx) % sourcePool.length];
      if (pick) {
        dayPlan[slot] = pick.id;
      }
    });
    updated[date] = dayPlan;
  });

  saveMealPlan(userId, updated);
  return updated;
}

export function getRecipeById(recipeId?: string): Recipe | undefined {
  if (!recipeId) return undefined;
  return CURATED_RECIPES.find((r) => r.id === recipeId);
}

export function buildGroceryList(plan: MealPlanMap, dates: string[]): GroceryItem[] {
  const map = new Map<
    string,
    { name: string; numericTotal: number; unit: string; nonNumeric: string[]; recipeCount: number }
  >();

  for (const date of dates) {
    const dayPlan = plan[date];
    if (!dayPlan) continue;
    for (const recipeId of Object.values(dayPlan)) {
      const recipe = getRecipeById(recipeId);
      if (!recipe) continue;
      for (const ing of recipe.ingredients) {
        const cleanName = ing.name.trim();
        const cleanUnit = ing.unit.trim();
        const key = `${cleanName.toLowerCase()}__${cleanUnit.toLowerCase()}`;
        const existing = map.get(key) || {
          name: cleanName.charAt(0).toUpperCase() + cleanName.slice(1),
          numericTotal: 0,
          unit: cleanUnit,
          nonNumeric: [],
          recipeCount: 0,
        };
        existing.recipeCount += 1;
        if (typeof ing.quantity === "number" && !Number.isNaN(ing.quantity)) {
          existing.numericTotal += ing.quantity;
        } else {
          existing.nonNumeric.push(String(ing.quantity));
        }
        map.set(key, existing);
      }
    }
  }

  return Array.from(map.entries())
    .map(([key, item]) => {
      const qtyRounded = Math.round(item.numericTotal * 10) / 10;
      const quantityText =
        item.numericTotal > 0
          ? `${qtyRounded} ${item.unit}`.trim()
          : `${item.nonNumeric[0] || "1"} ${item.unit}`.trim();
      return {
        key,
        name: item.name,
        quantityText,
        recipeCount: item.recipeCount,
      };
    })
    .sort((a, b) => a.name.localeCompare(b.name));
}
