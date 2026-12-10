"use client";

import React, { useState } from "react";
import { DetectedFoodItem, VerifiedFoodItem } from "@/types/nutrition";
import { Badge } from "../ui/Badge";
import { Button } from "../ui/Button";
import { Modal } from "../ui/Modal";
import { searchFoodDatabase, calculateNutritionFromGrams } from "@/lib/database/foodDatabase";
import { Trash2, Plus, Edit2, Check, Search, ShieldCheck, Sparkles, ArrowLeftRight } from "lucide-react";

interface DetectedFoodListProps {
  items: DetectedFoodItem[];
  onChange: (updatedItems: DetectedFoodItem[]) => void;
}

export function DetectedFoodList({ items, onChange }: DetectedFoodListProps) {
  const [editingId, setEditingId] = useState<string | null>(null);
  const [swapQuery, setSwapQuery] = useState("");
  const [isAddModalOpen, setIsAddModalOpen] = useState(false);
  const [addMode, setAddMode] = useState<"db" | "custom">("db");

  // Manual Add Search state
  const [searchQuery, setSearchQuery] = useState("");
  const [selectedFood, setSelectedFood] = useState<VerifiedFoodItem | null>(null);
  const [addGrams, setAddGrams] = useState(100);

  // Custom Food Add state
  const [customName, setCustomName] = useState("");
  const [customGrams, setCustomGrams] = useState(150);
  const [customCalories, setCustomCalories] = useState(200);
  const [customProtein, setCustomProtein] = useState(10);
  const [customCarbs, setCustomCarbs] = useState(22);
  const [customFat, setCustomFat] = useState(7);

  const searchResults = searchFoodDatabase(searchQuery);
  const swapResults = swapQuery.trim() ? searchFoodDatabase(swapQuery).slice(0, 5) : [];

  const handleUpdateItem = (id: string, updates: Partial<DetectedFoodItem>) => {
    const updated = items.map((item) => {
      if (item.id !== id) return item;

      const merged = { ...item, ...updates };

      if (updates.weightGrams && updates.weightGrams !== item.weightGrams) {
        const factor = updates.weightGrams / (item.weightGrams || 100);
        merged.calories = Math.round(item.calories * factor);
        merged.protein = Math.round(item.protein * factor * 10) / 10;
        merged.carbohydrates = Math.round(item.carbohydrates * factor * 10) / 10;
        merged.fat = Math.round(item.fat * factor * 10) / 10;
        if (item.fiber !== undefined) {
          merged.fiber = Math.round(item.fiber * factor * 10) / 10;
        }
        if (item.proteinConstituents && item.proteinConstituents.length > 0) {
          merged.proteinConstituents = item.proteinConstituents.map((pc) => ({
            ...pc,
            proteinGrams: Math.round(pc.proteinGrams * factor * 10) / 10,
          }));
        }
      }

      return merged;
    });

    onChange(updated);
  };

  const handleSwapFood = (id: string, replacement: VerifiedFoodItem) => {
    const target = items.find((it) => it.id === id);
    const grams = target?.weightGrams || replacement.gramsPerUnit || 100;
    const calc = calculateNutritionFromGrams(replacement, grams);

    handleUpdateItem(id, {
      foodName: replacement.name,
      matchedFoodId: replacement.id,
      servingUnit: replacement.defaultUnit,
      quantity: Math.max(0.5, Math.round((grams / replacement.gramsPerUnit) * 10) / 10),
      calories: calc.calories,
      protein: calc.protein,
      carbohydrates: calc.carbs,
      fat: calc.fat,
      fiber: calc.fiber,
      visualNotes: `Swapped to verified database record (${replacement.name})`,
      proteinConstituents:
        calc.protein > 0
          ? [{ ingredient: replacement.name, proteinGrams: calc.protein, category: "other" }]
          : undefined,
      source: "verified_db",
    });
    setSwapQuery("");
  };

  const handleRemoveItem = (id: string) => {
    onChange(items.filter((item) => item.id !== id));
  };

  const handleAddMissingFood = () => {
    if (addMode === "db") {
      if (!selectedFood) return;
      const nutrition = calculateNutritionFromGrams(selectedFood, addGrams);

      const newItem: DetectedFoodItem = {
        id: `item-${Date.now()}`,
        foodName: selectedFood.name,
        matchedFoodId: selectedFood.id,
        quantity: Math.max(0.5, Math.round((addGrams / selectedFood.gramsPerUnit) * 10) / 10),
        servingUnit: selectedFood.defaultUnit,
        weightGrams: addGrams,
        calories: nutrition.calories,
        protein: nutrition.protein,
        carbohydrates: nutrition.carbs,
        fat: nutrition.fat,
        fiber: nutrition.fiber,
        proteinConstituents:
          nutrition.protein > 0
            ? [{ ingredient: selectedFood.name, proteinGrams: nutrition.protein, category: "other" }]
            : undefined,
        source: "verified_db",
      };

      onChange([...items, newItem]);
      setIsAddModalOpen(false);
      setSelectedFood(null);
      setSearchQuery("");
      return;
    }

    if (!customName.trim()) return;
    const newCustom: DetectedFoodItem = {
      id: `custom-${Date.now()}`,
      foodName: customName.trim(),
      quantity: 1,
      servingUnit: "custom portion",
      weightGrams: Math.max(1, customGrams),
      calories: Math.max(0, Math.round(customCalories)),
      protein: Math.max(0, Math.round(customProtein * 10) / 10),
      carbohydrates: Math.max(0, Math.round(customCarbs * 10) / 10),
      fat: Math.max(0, Math.round(customFat * 10) / 10),
      proteinConstituents:
        customProtein > 0
          ? [{ ingredient: customName.trim(), proteinGrams: Math.round(customProtein * 10) / 10, category: "other" }]
          : undefined,
      source: "custom",
    };

    onChange([...items, newCustom]);
    setIsAddModalOpen(false);
    setCustomName("");
  };

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <div>
          <h4 className="font-bold text-sm text-[#173F35]">
            Detected Foods ({items.length})
          </h4>
          <p className="text-xs text-[#78847C]">
            Edit portions, swap items, or add missing foods before saving
          </p>
        </div>

        <Button
          size="sm"
          variant="outline"
          onClick={() => setIsAddModalOpen(true)}
          leftIcon={<Plus className="w-3.5 h-3.5" />}
        >
          Add Item
        </Button>
      </div>

      {items.length === 0 ? (
        <div className="p-8 text-center border border-dashed border-[#dbe2d8] rounded-xl bg-[#FAFAF7]">
          <p className="text-xs text-[#78847C] mb-3">No food items listed for this meal.</p>
          <Button size="sm" variant="secondary" onClick={() => setIsAddModalOpen(true)}>
            Add Food Manually
          </Button>
        </div>
      ) : (
        <div className="space-y-2.5">
          {items.map((item) => {
            const isEditing = editingId === item.id;

            return (
              <div
                key={item.id}
                className="bg-white rounded-xl border border-[#E2E8E2] p-4 shadow-xs flex flex-col sm:flex-row sm:items-start justify-between gap-3 transition-all"
              >
                <div className="flex-1 min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    {isEditing ? (
                      <input
                        type="text"
                        value={item.foodName}
                        onChange={(e) => handleUpdateItem(item.id, { foodName: e.target.value })}
                        className="px-2 py-1 text-sm font-bold border border-[#173F35] rounded-lg focus:outline-none"
                      />
                    ) : (
                      <h5 className="font-bold text-sm text-[#202B25]">{item.foodName}</h5>
                    )}

                    {item.source === "verified_db" ? (
                      <Badge variant="verified" size="sm">
                        <ShieldCheck className="w-3 h-3" />
                        Verified DB
                      </Badge>
                    ) : item.source === "custom" ? (
                      <Badge variant="outline" size="sm">
                        Custom
                      </Badge>
                    ) : (
                      <Badge variant="estimate" size="sm">
                        <Sparkles className="w-3 h-3" />
                        AI Estimate
                      </Badge>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center gap-3 text-xs text-[#78847C] mt-2">
                    <div className="flex items-center gap-1.5">
                      <span className="font-medium">Portion:</span>
                      {isEditing ? (
                        <div className="flex items-center gap-1">
                          <input
                            type="number"
                            min="5"
                            max="2000"
                            value={item.weightGrams}
                            onChange={(e) =>
                              handleUpdateItem(item.id, {
                                weightGrams: Math.max(1, Number(e.target.value)),
                              })
                            }
                            className="w-16 px-1.5 py-0.5 border border-[#dbe2d8] rounded text-xs font-semibold text-[#202B25]"
                          />
                          <span>g</span>
                        </div>
                      ) : (
                        <span className="font-semibold text-[#202B25]">
                          {item.weightGrams}g ({item.servingUnit})
                        </span>
                      )}
                    </div>

                    {isEditing ? (
                      <div className="flex flex-wrap items-center gap-2">
                        <label className="flex items-center gap-1 text-[11px]">
                          kcal
                          <input
                            type="number"
                            min="0"
                            value={item.calories}
                            onChange={(e) =>
                              handleUpdateItem(item.id, { calories: Math.max(0, Number(e.target.value)) })
                            }
                            className="w-14 px-1.5 py-0.5 border border-[#dbe2d8] rounded text-xs font-semibold text-[#173F35]"
                          />
                        </label>
                        <label className="flex items-center gap-1 text-[11px]">
                          P
                          <input
                            type="number"
                            min="0"
                            step="0.1"
                            value={item.protein}
                            onChange={(e) =>
                              handleUpdateItem(item.id, { protein: Math.max(0, Number(e.target.value)) })
                            }
                            className="w-12 px-1.5 py-0.5 border border-[#dbe2d8] rounded text-xs font-semibold text-[#245B48]"
                          />
                        </label>
                        <label className="flex items-center gap-1 text-[11px]">
                          C
                          <input
                            type="number"
                            min="0"
                            step="0.1"
                            value={item.carbohydrates}
                            onChange={(e) =>
                              handleUpdateItem(item.id, {
                                carbohydrates: Math.max(0, Number(e.target.value)),
                              })
                            }
                            className="w-12 px-1.5 py-0.5 border border-[#dbe2d8] rounded text-xs font-semibold text-[#202B25]"
                          />
                        </label>
                        <label className="flex items-center gap-1 text-[11px]">
                          F
                          <input
                            type="number"
                            min="0"
                            step="0.1"
                            value={item.fat}
                            onChange={(e) =>
                              handleUpdateItem(item.id, { fat: Math.max(0, Number(e.target.value)) })
                            }
                            className="w-12 px-1.5 py-0.5 border border-[#dbe2d8] rounded text-xs font-semibold text-[#D97706]"
                          />
                        </label>
                      </div>
                    ) : (
                      <div className="flex items-center gap-2 font-semibold">
                        <span className="text-[#173F35]">{item.calories} kcal</span>
                        <span>•</span>
                        <span className="text-[#245B48]">{item.protein}g P</span>
                        <span>•</span>
                        <span className="text-[#78847C]">{item.carbohydrates}g C</span>
                        <span>•</span>
                        <span className="text-[#D97706]">{item.fat}g F</span>
                      </div>
                    )}
                  </div>

                  {/* Inline Verified DB Swap when editing */}
                  {isEditing && (
                    <div className="mt-3 p-2.5 rounded-lg bg-[#F8F7F1] border border-[#E2E8E2] space-y-2">
                      <div className="flex items-center gap-1.5 text-[11px] font-semibold text-[#173F35]">
                        <ArrowLeftRight className="w-3.5 h-3.5" />
                        <span>Swap with Verified DB Food</span>
                      </div>
                      <input
                        type="text"
                        placeholder="Type food name to replace (e.g. Pasta, Dal, Paneer, Egg)..."
                        value={swapQuery}
                        onChange={(e) => setSwapQuery(e.target.value)}
                        className="w-full px-2.5 py-1.5 rounded-lg border border-[#dbe2d8] bg-white text-xs focus:outline-none focus:ring-1 focus:ring-[#173F35]"
                      />
                      {swapResults.length > 0 && (
                        <div className="space-y-1 max-h-28 overflow-y-auto">
                          {swapResults.map((candidate) => (
                            <button
                              key={candidate.id}
                              type="button"
                              onClick={() => handleSwapFood(item.id, candidate)}
                              className="w-full text-left px-2 py-1 rounded bg-white hover:bg-[#E8F1E8] text-xs flex items-center justify-between border border-[#EDF2EC]"
                            >
                              <span className="font-medium text-[#173F35]">{candidate.name}</span>
                              <span className="text-[11px] text-[#78847C]">
                                {candidate.caloriesPer100g} kcal/100g
                              </span>
                            </button>
                          ))}
                        </div>
                      )}
                    </div>
                  )}

                  {item.visualNotes && (
                    <p className="text-[11px] text-[#78847C] mt-1.5 leading-snug">
                      {item.visualNotes}
                    </p>
                  )}

                  {item.proteinConstituents && item.proteinConstituents.length > 0 && (
                    <div className="mt-2.5 flex flex-wrap items-center gap-1.5">
                      <span className="text-[10px] font-bold uppercase tracking-wide text-[#245B48]">
                        Protein Sources:
                      </span>
                      {item.proteinConstituents.map((pc, idx) => (
                        <span
                          key={`${item.id}-pc-${idx}`}
                          className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-[#E8F1E8]/80 border border-[#d6e5d6] text-[11px] text-[#173F35]"
                        >
                          <span className="font-medium">{pc.ingredient}</span>
                          <span className="font-bold text-[#245B48]">{pc.proteinGrams}g</span>
                        </span>
                      ))}
                    </div>
                  )}
                </div>

                <div className="flex items-center justify-end gap-1.5 shrink-0 self-end sm:self-start">
                  <button
                    type="button"
                    onClick={() => {
                      setSwapQuery("");
                      setEditingId(isEditing ? null : item.id);
                    }}
                    className="p-1.5 rounded-lg text-[#78847C] hover:text-[#173F35] hover:bg-[#E8F1E8] transition-colors"
                    title={isEditing ? "Done editing" : "Edit food"}
                  >
                    {isEditing ? <Check className="w-4 h-4 text-[#15803D]" /> : <Edit2 className="w-4 h-4" />}
                  </button>

                  <button
                    type="button"
                    onClick={() => handleRemoveItem(item.id)}
                    className="p-1.5 rounded-lg text-[#78847C] hover:text-[#D94841] hover:bg-[#FDE8E7] transition-colors"
                    title="Remove item"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Add Missing Food Modal */}
      <Modal
        isOpen={isAddModalOpen}
        onClose={() => setIsAddModalOpen(false)}
        title="Add Food Item"
        description="Pick from the verified nutrition database or enter custom food macros"
        maxWidth="md"
      >
        <div className="space-y-4">
          <div className="grid grid-cols-2 gap-2 p-1 rounded-xl bg-[#F8F7F1] border border-[#E2E8E2]">
            <button
              type="button"
              onClick={() => setAddMode("db")}
              className={`py-1.5 rounded-lg text-xs font-semibold transition-colors ${
                addMode === "db"
                  ? "bg-white text-[#173F35] shadow-xs"
                  : "text-[#78847C] hover:text-[#173F35]"
              }`}
            >
              Verified Database
            </button>
            <button
              type="button"
              onClick={() => setAddMode("custom")}
              className={`py-1.5 rounded-lg text-xs font-semibold transition-colors ${
                addMode === "custom"
                  ? "bg-white text-[#173F35] shadow-xs"
                  : "text-[#78847C] hover:text-[#173F35]"
              }`}
            >
              Custom Food
            </button>
          </div>

          {addMode === "db" ? (
            <>
              <div className="relative">
                <Search className="w-4 h-4 text-[#78847C] absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  placeholder="Search foods (e.g. Chapati, Pasta, Dal, Rice, Egg)..."
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  className="w-full pl-9 pr-4 py-2 rounded-xl border border-[#dbe2d8] text-sm focus:outline-none focus:ring-2 focus:ring-[#173F35]"
                />
              </div>

              <div className="max-h-40 overflow-y-auto space-y-1 border border-[#EDF2EC] rounded-xl p-1 bg-white">
                {searchResults.map((f) => {
                  const isSelected = selectedFood?.id === f.id;
                  return (
                    <button
                      key={f.id}
                      type="button"
                      onClick={() => {
                        setSelectedFood(f);
                        setAddGrams(f.gramsPerUnit || 100);
                      }}
                      className={`w-full flex items-center justify-between p-2 rounded-lg text-left text-xs transition-colors ${
                        isSelected
                          ? "bg-[#E8F1E8] text-[#173F35] font-semibold"
                          : "hover:bg-[#F8F7F1] text-[#202B25]"
                      }`}
                    >
                      <span>{f.name}</span>
                      <span className="text-[#78847C]">
                        ~{f.gramsPerUnit}g • {f.caloriesPer100g} kcal/100g
                      </span>
                    </button>
                  );
                })}
              </div>

              {selectedFood && (
                <div className="p-3 bg-[#F8F7F1] rounded-xl border border-[#E2E8E2] flex items-center justify-between">
                  <div>
                    <p className="text-xs font-bold text-[#173F35]">{selectedFood.name}</p>
                    <div className="flex items-center gap-1.5 mt-1">
                      <label className="text-xs text-[#78847C]">Weight:</label>
                      <input
                        type="number"
                        min="5"
                        max="1500"
                        value={addGrams}
                        onChange={(e) => setAddGrams(Math.max(1, Number(e.target.value)))}
                        className="w-16 px-1.5 py-0.5 border border-[#dbe2d8] rounded text-xs font-semibold"
                      />
                      <span className="text-xs text-[#78847C]">g</span>
                    </div>
                  </div>

                  <div className="text-right text-xs">
                    <span className="font-bold text-[#173F35]">
                      {calculateNutritionFromGrams(selectedFood, addGrams).calories} kcal
                    </span>
                  </div>
                </div>
              )}
            </>
          ) : (
            <div className="space-y-3">
              <div>
                <label className="block text-xs font-semibold text-[#202B25] mb-1">Food Name</label>
                <input
                  type="text"
                  placeholder="e.g. Whey Protein Shake, Homemade Pesto Pasta"
                  value={customName}
                  onChange={(e) => setCustomName(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-[#dbe2d8] text-sm focus:outline-none focus:ring-2 focus:ring-[#173F35]"
                />
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
                <div>
                  <label className="block text-[11px] font-medium text-[#78847C] mb-1">Weight (g)</label>
                  <input
                    type="number"
                    min="1"
                    value={customGrams}
                    onChange={(e) => setCustomGrams(Number(e.target.value))}
                    className="w-full px-2.5 py-1.5 rounded-lg border border-[#dbe2d8] text-xs font-semibold"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-medium text-[#78847C] mb-1">Calories</label>
                  <input
                    type="number"
                    min="0"
                    value={customCalories}
                    onChange={(e) => setCustomCalories(Number(e.target.value))}
                    className="w-full px-2.5 py-1.5 rounded-lg border border-[#dbe2d8] text-xs font-semibold"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-medium text-[#78847C] mb-1">Protein (g)</label>
                  <input
                    type="number"
                    min="0"
                    step="0.1"
                    value={customProtein}
                    onChange={(e) => setCustomProtein(Number(e.target.value))}
                    className="w-full px-2.5 py-1.5 rounded-lg border border-[#dbe2d8] text-xs font-semibold"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-medium text-[#78847C] mb-1">Carbs (g)</label>
                  <input
                    type="number"
                    min="0"
                    step="0.1"
                    value={customCarbs}
                    onChange={(e) => setCustomCarbs(Number(e.target.value))}
                    className="w-full px-2.5 py-1.5 rounded-lg border border-[#dbe2d8] text-xs font-semibold"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-medium text-[#78847C] mb-1">Fat (g)</label>
                  <input
                    type="number"
                    min="0"
                    step="0.1"
                    value={customFat}
                    onChange={(e) => setCustomFat(Number(e.target.value))}
                    className="w-full px-2.5 py-1.5 rounded-lg border border-[#dbe2d8] text-xs font-semibold"
                  />
                </div>
              </div>
            </div>
          )}

          <div className="flex justify-end gap-2 pt-2">
            <Button variant="outline" size="sm" onClick={() => setIsAddModalOpen(false)}>
              Cancel
            </Button>
            <Button
              variant="primary"
              size="sm"
              disabled={addMode === "db" ? !selectedFood : !customName.trim()}
              onClick={handleAddMissingFood}
            >
              Add to Meal
            </Button>
          </div>
        </div>
      </Modal>
    </div>
  );
}
