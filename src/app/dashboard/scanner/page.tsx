"use client";

import React, { useState, useEffect, useCallback } from "react";
import { useRouter } from "next/navigation";
import { AppShell } from "@/components/layout/AppShell";
import { ImageUploader } from "@/components/scanner/ImageUploader";
import { LiveScanResult } from "@/components/scanner/LiveAICamera";
import { BarcodeScanResult } from "@/components/scanner/BarcodeScanner";
import { DetectedFoodList } from "@/components/scanner/DetectedFoodList";
import { NutritionReviewCard } from "@/components/scanner/NutritionReviewCard";
import { classifyMealImageLocally } from "@/lib/ai/localFoodVision";
import { DetectedFoodItem } from "@/types/nutrition";
import { Button } from "@/components/ui/Button";
import { Sparkles, ShieldCheck, RefreshCw, AlertCircle, Radio } from "lucide-react";

export default function MealScannerPage() {
  const router = useRouter();
  const [selectedImage, setSelectedImage] = useState<string | null>(null);
  const [fileInfo, setFileInfo] = useState<{ name: string; type: string } | undefined>();
  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const [analyzingLabel, setAnalyzingLabel] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);
  const [analysisError, setAnalysisError] = useState<string | null>(null);
  const [detectedItems, setDetectedItems] = useState<DetectedFoodItem[]>([]);
  const [analysisMeta, setAnalysisMeta] = useState<{
    provider?: string;
    model?: string;
    description?: string;
    mealTitle?: string;
    aiConfigured?: boolean;
    fallbackReason?: string;
  } | null>(null);

  const [isLiveAiReady, setIsLiveAiReady] = useState<boolean>(true);
  const [cloudVisionConfigured, setCloudVisionConfigured] = useState<boolean>(false);

  useEffect(() => {
    let active = true;
    fetch("/api/analyze-meal")
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (!active || !data) return;
        setIsLiveAiReady(Boolean(data.configured));
        setCloudVisionConfigured(Boolean(data.cloudVisionConfigured));
      })
      .catch(() => {
        if (!active) return;
        setIsLiveAiReady(true);
      });

    return () => {
      active = false;
    };
  }, []);

  const analyzePhoto = useCallback(async (imageBase64: string, info?: { name: string; type: string }) => {
    setIsAnalyzing(true);
    setAnalyzingLabel("Identifying food items & protein constituents...");
    setAnalysisError(null);

    try {
      let handledByServer = false;
      let fallbackReason: string | undefined;

      try {
        const res = await fetch("/api/analyze-meal", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            imageBase64,
            mimeType: info?.type || "image/jpeg",
            fileName: info?.name || "meal_photo.jpg",
            mode: "photo",
          }),
        });

        const data = await res.json();

        if (res.ok && data.success && !data.useLocalAI) {
          handledByServer = true;
          setDetectedItems(data.items || []);
          setAnalysisMeta({
            provider: data.provider,
            model: data.model,
            description: data.description,
            mealTitle: data.mealTitle,
            aiConfigured: true,
          });
        } else if (data?.useLocalAI) {
          fallbackReason = data.reason;
        } else if (!res.ok && !data?.useLocalAI) {
          throw new Error(data.error || "Failed to analyze meal photo.");
        }
      } catch (serverErr) {
        fallbackReason = (serverErr as Error)?.message;
        console.warn("Falling back to Built-in Food Vision AI:", serverErr);
      }

      if (!handledByServer) {
        setAnalyzingLabel("Analyzing photo with Built-in Food AI...");
        const localResult = await classifyMealImageLocally(imageBase64, {
          mode: "photo",
          onProgress: (progressInfo) => {
            if (typeof progressInfo.progress === "number") {
              setAnalyzingLabel(
                `Loading Built-in Food AI (${Math.round(progressInfo.progress)}%)...`
              );
            }
          },
        });

        setDetectedItems(localResult.items);
        setAnalysisMeta({
          provider: localResult.provider,
          model: localResult.model,
          description: localResult.description,
          mealTitle: localResult.mealTitle,
          aiConfigured: true,
          fallbackReason,
        });
      }
    } catch (err: unknown) {
      const error = err as Error;
      setAnalysisError(error.message || "An error occurred during vision analysis. Please retry.");
    } finally {
      setIsAnalyzing(false);
      setAnalyzingLabel(null);
    }
  }, []);

  // Direct identification: analyze automatically as soon as a photo is uploaded or snapped
  const handleImageSelected = (base64: string, info?: { name: string; type: string }) => {
    setSelectedImage(base64);
    setFileInfo(info);
    setDetectedItems([]);
    setAnalysisError(null);
    setAnalysisMeta(null);
    void analyzePhoto(base64, info);
  };

  const handleLiveScanResult = (result: LiveScanResult) => {
    setSelectedImage(result.imageBase64);
    setFileInfo({ name: "live_ai_meal.jpg", type: "image/jpeg" });
    setDetectedItems(result.items);
    setAnalysisError(null);
    setAnalysisMeta({
      provider: result.provider,
      model: result.model,
      description: result.description,
      mealTitle: result.mealTitle,
      aiConfigured: true,
    });
  };

  const handleBarcodeResult = (result: BarcodeScanResult) => {
    setSelectedImage(result.imageUrl || null);
    setFileInfo(undefined);
    setDetectedItems([result.item]);
    setAnalysisError(null);
    setAnalysisMeta({
      provider: "openfoodfacts_barcode",
      model: `Barcode ${result.barcode}`,
      description: `Matched packaged product "${result.item.foodName}" via Open Food Facts.`,
      mealTitle: result.item.foodName,
      aiConfigured: true,
    });
  };

  const handleClearImage = () => {
    setSelectedImage(null);
    setFileInfo(undefined);
    setDetectedItems([]);
    setAnalysisError(null);
    setAnalysisMeta(null);
  };

  const handleMealSaved = () => {
    if (typeof window !== "undefined") {
      window.dispatchEvent(new Event("nutritrack_meal_updated"));
    }
    router.push("/dashboard");
  };

  return (
    <AppShell title="AI Meal Scanner">
      <div className="max-w-4xl mx-auto space-y-6">
        {/* Intro Banner */}
        <div className="bg-white rounded-2xl border border-[#E2E8E2] p-5 shadow-xs">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <div className="flex items-center gap-2 text-xs font-semibold text-[#173F35] uppercase tracking-wider mb-1">
                <Sparkles className="w-3.5 h-3.5" />
                <span>Direct Live AI & Vision Recognition</span>
              </div>
              <h2 className="text-xl font-bold text-[#173F35]">Live AI or Snap Your Meal</h2>
              <p className="text-xs text-[#78847C] mt-0.5">
                Use Live AI Camera to identify food in real time, or drop a photo for instant automatic detection.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2 shrink-0">
              {isLiveAiReady && (
                <div className="inline-flex items-center gap-1.5 text-xs px-3 py-1.5 rounded-full font-semibold border text-[#15803D] bg-[#DCFCE7] border-[#BBF7D0]">
                  <Radio className="w-3.5 h-3.5" />
                  <span>{cloudVisionConfigured ? "Cloud Vision AI" : "Direct Live AI"}</span>
                </div>
              )}

              <div className="flex items-center gap-1.5 text-xs text-[#15803D] bg-[#E8F1E8] px-3 py-1.5 rounded-full font-semibold">
                <ShieldCheck className="w-4 h-4" />
                <span>Verified Indian & Global DB</span>
              </div>
            </div>
          </div>
        </div>

        {/* Step 1 & 2: Live AI Camera / Direct Photo Uploader */}
        <div className="bg-white rounded-2xl border border-[#E2E8E2] p-5 shadow-xs">
          <ImageUploader
            selectedImage={selectedImage}
            onImageSelected={handleImageSelected}
            onLiveScanResult={handleLiveScanResult}
            onBarcodeResult={handleBarcodeResult}
            onClear={handleClearImage}
            isAnalyzing={isAnalyzing}
            analyzingLabel={analyzingLabel}
          />

          {/* Re-analyze trigger only if user wants to run analysis again manually */}
          {selectedImage && !isAnalyzing && (
            <div className="mt-4 flex flex-col sm:flex-row items-center justify-between gap-3 p-3.5 bg-[#F8F7F1] rounded-xl border border-[#E2E8E2]">
              <div className="text-xs text-[#78847C]">
                {detectedItems.length > 0
                  ? `Identified ${detectedItems.length} food item${detectedItems.length !== 1 ? "s" : ""} directly from your photo.`
                  : "No items detected yet. You can re-run AI detection or add items manually."}
              </div>
              <Button
                variant="outline"
                size="sm"
                onClick={() => analyzePhoto(selectedImage, fileInfo)}
                isLoading={isAnalyzing}
                leftIcon={<RefreshCw className="w-3.5 h-3.5" />}
              >
                Re-analyze Photo
              </Button>
            </div>
          )}

          {/* Error Banner & Retry */}
          {analysisError && (
            <div className="mt-4 p-4 bg-[#FDE8E7] border border-[#f5c6c4] rounded-xl flex flex-wrap items-center justify-between gap-3 text-xs text-[#D94841]">
              <div className="flex items-center gap-2">
                <AlertCircle className="w-4 h-4 shrink-0" />
                <span>{analysisError}</span>
              </div>
              <Button
                size="sm"
                variant="danger"
                onClick={() => selectedImage && analyzePhoto(selectedImage, fileInfo)}
                leftIcon={<RefreshCw className="w-3.5 h-3.5" />}
              >
                Retry
              </Button>
            </div>
          )}
        </div>

        {/* Step 3: Editable Detection Review Table & Nutrition Summary */}
        {detectedItems.length > 0 && (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
            {/* Left Column: Editable Foods List */}
            <div className="lg:col-span-7 bg-white rounded-2xl border border-[#E2E8E2] p-5 shadow-xs space-y-4">
              {analysisMeta && (
                <div
                  className={`p-3 rounded-xl text-xs space-y-1.5 border ${
                    analysisMeta.provider !== "local_food_vision"
                      ? "bg-[#E8F1E8]/70 border-[#d6e5d6] text-[#173F35]"
                      : "bg-[#FEF3C7]/50 border-[#FDE68A] text-[#92400E]"
                  }`}
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex-1 min-w-0">
                      <strong>Detection Status:</strong> {analysisMeta.description}
                    </div>
                    <span className="text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded bg-white border border-[#d6e5d6] text-[#173F35] shrink-0">
                      {analysisMeta.provider !== "local_food_vision"
                        ? analysisMeta.model || "Cloud Vision AI"
                        : analysisMeta.model || "Food-101 Vision AI"}
                    </span>
                  </div>
                  {analysisMeta.provider === "local_food_vision" && (
                    <p className="text-[11px] opacity-90">
                      Running offline Food-101 classifier (101 dish labels). For exact multi-item &amp; Indian ingredient detection, set <code>GROQ_API_KEY</code> (free at console.groq.com) or an active <code>GEMINI_API_KEY</code> in your server environment variables.
                    </p>
                  )}
                </div>
              )}

              <DetectedFoodList items={detectedItems} onChange={setDetectedItems} />
            </div>

            {/* Right Column: Nutrition Totals Card & Save to Diary */}
            <div className="lg:col-span-5 sticky top-20">
              <NutritionReviewCard
                items={detectedItems}
                imageUrl={selectedImage || undefined}
                suggestedMealName={analysisMeta?.mealTitle}
                onSaved={handleMealSaved}
                isSaving={isSaving}
                setIsSaving={setIsSaving}
              />
            </div>
          </div>
        )}
      </div>
    </AppShell>
  );
}
