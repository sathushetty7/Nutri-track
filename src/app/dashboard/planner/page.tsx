"use client";

import React, { useState, useEffect, useCallback } from "react";
import { AppShell } from "@/components/layout/AppShell";
import { Card, CardContent, CardHeader } from "@/components/ui/Card";
import { Button } from "@/components/ui/Button";
import { Modal } from "@/components/ui/Modal";
import { Badge } from "@/components/ui/Badge";
import { ProgressBar } from "@/components/ui/ProgressBar";
import { getCurrentUser } from "@/lib/services/authService";
import { getUserProfile, getUserNutritionGoals } from "@/lib/services/profileService";
import { createMeal } from "@/lib/services/mealService";
import { matchRecipesWithIngredients } from "@/lib/services/recipeMatcher";
import { CURATED_RECIPES } from "@/lib/database/recipesCatalog";
import {
  getUpcomingWeekDates,
  getMealPlan,
  assignPlannedRecipe,
  autoGenerateWeekPlan,
  getRecipeById,
  buildGroceryList,
  MealPlanMap,
} from "@/lib/services/plannerService";
import { MealType, NutritionGoal, Recipe, UserProfile } from "@/types/nutrition";
import {
  CalendarDays,
  Sparkles,
  ShoppingBasket,
  Plus,
  Trash2,
  CheckCircle2,
  Utensils,
  Check,
} from "lucide-react";

const MEAL_SLOTS: Array<{ key: MealType; label: string }> = [
  { key: "breakfast", label: "Breakfast" },
  { key: "lunch", label: "Lunch" },
  { key: "dinner", label: "Dinner" },
  { key: "snack", label: "Snack" },
];

export default function MealPlannerPage() {
  const [userId, setUserId] = useState("demo-user-101");
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [goals, setGoals] = useState<NutritionGoal | null>(null);
  const [weekDates] = useState<string[]>(() => getUpcomingWeekDates());
  const [selectedDate, setSelectedDate] = useState<string>(() => getUpcomingWeekDates()[0]);
  const [plan, setPlan] = useState<MealPlanMap>({});
  const [activeTab, setActiveTab] = useState<"schedule" | "grocery">("schedule");
  const [checkedGroceries, setCheckedGroceries] = useState<Record<string, boolean>>({});
  const [pickerSlot, setPickerSlot] = useState<MealType | null>(null);
  const [loggedKey, setLoggedKey] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(true);

  const loadPlanner = useCallback(async () => {
    try {
      const session = await getCurrentUser();
      const activeUserId = session.user?.id || "demo-user-101";
      setUserId(activeUserId);

      const [prof, userGoals] = await Promise.all([
        getUserProfile(activeUserId),
        getUserNutritionGoals(activeUserId),
      ]);
      setProfile(prof);
      setGoals(userGoals);
      setPlan(getMealPlan(activeUserId));
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadPlanner();
  }, [loadPlanner]);

  const safeRecipes = matchRecipesWithIngredients(
    [],
    {
      dietaryPreference: profile?.dietaryPreference,
      userAllergies: profile?.allergies || [],
    },
    CURATED_RECIPES
  ).map((m) => m.recipe);

  const availableRecipes = safeRecipes.length > 0 ? safeRecipes : CURATED_RECIPES;

  const handleAutoFillWeek = () => {
    const updated = autoGenerateWeekPlan(
      userId,
      weekDates,
      profile?.dietaryPreference,
      profile?.allergies || []
    );
    setPlan(updated);
  };

  const handleAssignRecipe = (slot: MealType, recipeId: string | null) => {
    const updated = assignPlannedRecipe(userId, selectedDate, slot, recipeId);
    setPlan(updated);
    setPickerSlot(null);
  };

  const handleLogToDiary = async (slot: MealType, recipe: Recipe) => {
    const key = `${selectedDate}-${slot}`;
    await createMeal(userId, {
      mealName: recipe.name,
      mealType: slot,
      mealImageUrl: recipe.imageUrl,
      mealDate: selectedDate,
      mealTime: new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", hour12: false }),
      totalCalories: recipe.caloriesPerServing,
      totalProtein: recipe.proteinPerServing,
      totalCarbs: recipe.carbsPerServing,
      totalFat: recipe.fatPerServing,
      notes: `Logged from Weekly Meal Planner (${recipe.cuisine})`,
      items: recipe.ingredients.map((ing, idx) => ({
        id: `plan-item-${Date.now()}-${idx}`,
        foodName: ing.name,
        quantity: typeof ing.quantity === "number" ? ing.quantity : 1,
        servingUnit: ing.unit,
        weightGrams: 100,
        calories: Math.round(recipe.caloriesPerServing / recipe.ingredients.length),
        protein: Math.round((recipe.proteinPerServing / recipe.ingredients.length) * 10) / 10,
        carbohydrates: Math.round((recipe.carbsPerServing / recipe.ingredients.length) * 10) / 10,
        fat: Math.round((recipe.fatPerServing / recipe.ingredients.length) * 10) / 10,
        fiber: recipe.fiberPerServing
          ? Math.round((recipe.fiberPerServing / recipe.ingredients.length) * 10) / 10
          : undefined,
        source: "verified_db",
      })),
    });

    if (typeof window !== "undefined") {
      window.dispatchEvent(new Event("nutritrack_meal_updated"));
    }
    setLoggedKey(key);
    setTimeout(() => setLoggedKey(null), 2000);
  };

  const selectedDayPlan = plan[selectedDate] || {};
  const dayMacros = MEAL_SLOTS.reduce(
    (acc, slot) => {
      const recipe = getRecipeById(selectedDayPlan[slot.key]);
      if (!recipe) return acc;
      acc.calories += recipe.caloriesPerServing;
      acc.protein += recipe.proteinPerServing;
      acc.carbs += recipe.carbsPerServing;
      acc.fat += recipe.fatPerServing;
      acc.fiber += recipe.fiberPerServing || 0;
      return acc;
    },
    { calories: 0, protein: 0, carbs: 0, fat: 0, fiber: 0 }
  );

  const groceryItems = buildGroceryList(plan, weekDates);

  const formatDayShort = (dateStr: string, index: number) => {
    const d = new Date(`${dateStr}T00:00:00`);
    const weekday = new Intl.DateTimeFormat("en-US", { weekday: "short" }).format(d);
    const dayNum = d.getDate();
    return { weekday: index === 0 ? "Today" : weekday, dayNum };
  };

  if (isLoading || !goals) {
    return (
      <AppShell title="Weekly Meal Planner">
        <div className="flex items-center justify-center min-h-[50vh]">
          <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-[#173F35]" />
        </div>
      </AppShell>
    );
  }

  return (
    <AppShell title="Weekly Meal Planner">
      <div className="max-w-5xl mx-auto space-y-6">
        {/* Header Card */}
        <div className="bg-white rounded-2xl border border-[#E2E8E2] p-5 shadow-xs flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <div className="flex items-center gap-2 text-xs font-semibold text-[#173F35] uppercase tracking-wider mb-1">
              <CalendarDays className="w-3.5 h-3.5" />
              <span>7-Day Diet & Allergy-Safe Schedule</span>
            </div>
            <h2 className="text-xl font-bold text-[#173F35]">Weekly Meal Planner & Grocery List</h2>
            <p className="text-xs text-[#78847C] mt-0.5">
              Plan balanced meals across the week, log any planned meal to your diary in one click, and generate your grocery list automatically.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <Button
              variant="primary"
              size="sm"
              onClick={handleAutoFillWeek}
              leftIcon={<Sparkles className="w-3.5 h-3.5" />}
            >
              Auto-Fill Balanced Week
            </Button>
          </div>
        </div>

        {/* Mode Toggle */}
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setActiveTab("schedule")}
            className={`inline-flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-semibold border transition-colors ${
              activeTab === "schedule"
                ? "bg-[#173F35] text-white border-[#173F35]"
                : "bg-white text-[#78847C] border-[#E2E8E2] hover:text-[#173F35]"
            }`}
          >
            <Utensils className="w-3.5 h-3.5" />
            <span>7-Day Schedule</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab("grocery")}
            className={`inline-flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-semibold border transition-colors ${
              activeTab === "grocery"
                ? "bg-[#173F35] text-white border-[#173F35]"
                : "bg-white text-[#78847C] border-[#E2E8E2] hover:text-[#173F35]"
            }`}
          >
            <ShoppingBasket className="w-3.5 h-3.5" />
            <span>Grocery List ({groceryItems.length})</span>
          </button>
        </div>

        {activeTab === "schedule" ? (
          <>
            {/* 7-Day Selector Strip */}
            <div className="grid grid-cols-7 gap-2">
              {weekDates.map((dateStr, idx) => {
                const { weekday, dayNum } = formatDayShort(dateStr, idx);
                const isSelected = dateStr === selectedDate;
                const count = Object.keys(plan[dateStr] || {}).length;
                return (
                  <button
                    key={dateStr}
                    type="button"
                    onClick={() => setSelectedDate(dateStr)}
                    className={`p-2.5 rounded-xl border text-center transition-all ${
                      isSelected
                        ? "bg-[#173F35] text-white border-[#173F35] shadow-xs"
                        : "bg-white text-[#202B25] border-[#E2E8E2] hover:border-[#A8BFA5]"
                    }`}
                  >
                    <span className={`block text-[10px] font-semibold uppercase ${isSelected ? "text-[#A8BFA5]" : "text-[#78847C]"}`}>
                      {weekday}
                    </span>
                    <span className="text-base font-bold block leading-tight mt-0.5">{dayNum}</span>
                    <span className={`text-[10px] mt-0.5 block ${isSelected ? "text-[#E8F1E8]" : "text-[#78847C]"}`}>
                      {count}/4 meals
                    </span>
                  </button>
                );
              })}
            </div>

            {/* Selected Day Macro Summary vs Goals */}
            <Card className="border border-[#E2E8E2]">
              <CardContent className="p-5 grid grid-cols-2 sm:grid-cols-4 gap-4">
                <div>
                  <div className="flex justify-between text-xs font-semibold mb-1">
                    <span className="text-[#78847C]">Planned Calories</span>
                    <span className="text-[#173F35]">
                      {dayMacros.calories} / {goals.caloriesTarget}
                    </span>
                  </div>
                  <ProgressBar value={dayMacros.calories} max={goals.caloriesTarget} color="#173F35" height="sm" />
                </div>
                <div>
                  <div className="flex justify-between text-xs font-semibold mb-1">
                    <span className="text-[#78847C]">Protein</span>
                    <span className="text-[#245B48]">
                      {Math.round(dayMacros.protein * 10) / 10}g / {goals.proteinTarget}g
                    </span>
                  </div>
                  <ProgressBar value={dayMacros.protein} max={goals.proteinTarget} color="#245B48" height="sm" />
                </div>
                <div>
                  <div className="flex justify-between text-xs font-semibold mb-1">
                    <span className="text-[#78847C]">Carbs</span>
                    <span className="text-[#202B25]">
                      {Math.round(dayMacros.carbs * 10) / 10}g / {goals.carbsTarget}g
                    </span>
                  </div>
                  <ProgressBar value={dayMacros.carbs} max={goals.carbsTarget} color="#A8BFA5" height="sm" />
                </div>
                <div>
                  <div className="flex justify-between text-xs font-semibold mb-1">
                    <span className="text-[#78847C]">Fiber</span>
                    <span className="text-[#15803D]">
                      {Math.round(dayMacros.fiber * 10) / 10}g / {goals.fiberTarget || 30}g
                    </span>
                  </div>
                  <ProgressBar value={dayMacros.fiber} max={goals.fiberTarget || 30} color="#15803D" height="sm" />
                </div>
              </CardContent>
            </Card>

            {/* Meal Slots Grid */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {MEAL_SLOTS.map((slot) => {
                const plannedRecipe = getRecipeById(selectedDayPlan[slot.key]);
                const slotLogged = loggedKey === `${selectedDate}-${slot.key}`;

                return (
                  <Card key={slot.key} className="border border-[#E2E8E2]">
                    <CardHeader className="py-3.5 flex flex-row items-center justify-between">
                      <span className="text-sm font-bold text-[#173F35]">{slot.label}</span>
                      {plannedRecipe ? (
                        <button
                          type="button"
                          onClick={() => handleAssignRecipe(slot.key, null)}
                          className="p-1.5 rounded-lg text-[#78847C] hover:text-[#D94841] hover:bg-[#FDE8E7] transition-colors"
                          title="Clear slot"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      ) : (
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() => setPickerSlot(slot.key)}
                          leftIcon={<Plus className="w-3.5 h-3.5" />}
                        >
                          Assign Meal
                        </Button>
                      )}
                    </CardHeader>

                    <CardContent className="p-4 pt-2">
                      {plannedRecipe ? (
                        <div className="space-y-3">
                          <div>
                            <h4 className="font-bold text-sm text-[#202B25]">{plannedRecipe.name}</h4>
                            <p className="text-xs text-[#78847C] mt-0.5 line-clamp-2">
                              {plannedRecipe.description}
                            </p>
                          </div>

                          <div className="flex flex-wrap items-center gap-2 text-xs font-semibold">
                            <Badge variant="mint" size="sm">
                              {plannedRecipe.caloriesPerServing} kcal
                            </Badge>
                            <Badge variant="verified" size="sm">
                              {plannedRecipe.proteinPerServing}g P
                            </Badge>
                            <span className="text-[#78847C]">
                              {plannedRecipe.carbsPerServing}g C • {plannedRecipe.fatPerServing}g F
                            </span>
                          </div>

                          <div className="flex items-center gap-2 pt-1">
                            <Button
                              size="sm"
                              variant="primary"
                              onClick={() => void handleLogToDiary(slot.key, plannedRecipe)}
                              leftIcon={
                                slotLogged ? (
                                  <CheckCircle2 className="w-3.5 h-3.5" />
                                ) : (
                                  <Check className="w-3.5 h-3.5" />
                                )
                              }
                            >
                              {slotLogged ? "Logged to Diary" : "Log to Diary"}
                            </Button>
                            <Button
                              size="sm"
                              variant="outline"
                              onClick={() => setPickerSlot(slot.key)}
                            >
                              Swap
                            </Button>
                          </div>
                        </div>
                      ) : (
                        <div className="p-5 text-center border border-dashed border-[#dbe2d8] rounded-xl bg-[#FAFAF7] text-xs text-[#78847C]">
                          No {slot.label.toLowerCase()} planned for this day yet.
                        </div>
                      )}
                    </CardContent>
                  </Card>
                );
              })}
            </div>
          </>
        ) : (
          /* Grocery List View */
          <Card className="border border-[#E2E8E2]">
            <CardHeader className="py-4 flex flex-row items-center justify-between">
              <div>
                <h3 className="font-bold text-base text-[#173F35]">
                  Weekly Grocery List ({groceryItems.length} ingredients)
                </h3>
                <p className="text-xs text-[#78847C]">
                  Automatically compiled from all recipes planned over the next 7 days
                </p>
              </div>
              {Object.keys(checkedGroceries).length > 0 && (
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => setCheckedGroceries({})}
                >
                  Uncheck All
                </Button>
              )}
            </CardHeader>

            <CardContent className="p-5">
              {groceryItems.length === 0 ? (
                <div className="p-8 text-center border border-dashed border-[#dbe2d8] rounded-xl bg-[#FAFAF7] space-y-3">
                  <p className="text-xs text-[#78847C]">
                    No meals are planned yet. Auto-fill your week or assign recipes to build your grocery list.
                  </p>
                  <Button
                    size="sm"
                    variant="primary"
                    onClick={handleAutoFillWeek}
                    leftIcon={<Sparkles className="w-3.5 h-3.5" />}
                  >
                    Auto-Fill Balanced Week
                  </Button>
                </div>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  {groceryItems.map((item) => {
                    const checked = Boolean(checkedGroceries[item.key]);
                    return (
                      <button
                        key={item.key}
                        type="button"
                        onClick={() =>
                          setCheckedGroceries((prev) => ({ ...prev, [item.key]: !prev[item.key] }))
                        }
                        className={`flex items-center justify-between p-3 rounded-xl border text-left transition-all ${
                          checked
                            ? "bg-[#E8F1E8]/60 border-[#d6e5d6] opacity-65"
                            : "bg-white border-[#E2E8E2] hover:border-[#A8BFA5]"
                        }`}
                      >
                        <div className="flex items-center gap-2.5 min-w-0">
                          <span
                            className={`w-4 h-4 rounded border flex items-center justify-center shrink-0 ${
                              checked
                                ? "bg-[#173F35] border-[#173F35] text-white"
                                : "border-[#dbe2d8] bg-white"
                            }`}
                          >
                            {checked && <Check className="w-3 h-3" />}
                          </span>
                          <span
                            className={`text-xs font-semibold truncate ${
                              checked ? "line-through text-[#78847C]" : "text-[#202B25]"
                            }`}
                          >
                            {item.name}
                          </span>
                        </div>
                        <span className="text-xs font-bold text-[#173F35] shrink-0 ml-2">
                          {item.quantityText}
                        </span>
                      </button>
                    );
                  })}
                </div>
              )}
            </CardContent>
          </Card>
        )}
      </div>

      {/* Recipe Picker Modal */}
      <Modal
        isOpen={pickerSlot !== null}
        onClose={() => setPickerSlot(null)}
        title={`Select ${pickerSlot ? pickerSlot.charAt(0).toUpperCase() + pickerSlot.slice(1) : "Meal"}`}
        description="Filtered automatically for your dietary preference and recorded allergies"
        maxWidth="lg"
      >
        <div className="space-y-2.5 max-h-[60vh] overflow-y-auto pr-1">
          {availableRecipes.map((recipe) => (
            <button
              key={recipe.id}
              type="button"
              onClick={() => pickerSlot && handleAssignRecipe(pickerSlot, recipe.id)}
              className="w-full p-3.5 rounded-xl border border-[#E2E8E2] hover:border-[#173F35] hover:bg-[#F8F7F1] text-left transition-all flex items-center justify-between gap-3"
            >
              <div className="min-w-0">
                <p className="text-sm font-bold text-[#173F35] truncate">{recipe.name}</p>
                <p className="text-xs text-[#78847C] truncate mt-0.5">{recipe.description}</p>
              </div>
              <div className="text-right shrink-0">
                <span className="block text-xs font-bold text-[#173F35]">
                  {recipe.caloriesPerServing} kcal
                </span>
                <span className="text-[11px] font-semibold text-[#245B48]">
                  {recipe.proteinPerServing}g P
                </span>
              </div>
            </button>
          ))}
        </div>
      </Modal>
    </AppShell>
  );
}
