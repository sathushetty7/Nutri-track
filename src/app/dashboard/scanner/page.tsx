"use client";

import React, { useState, useEffect, useCallback } from "react";
import { useRouter } from "next/navigation";
import { AppShell } from "@/components/layout/AppShell";
import { ImageUploader } from "@/components/scanner/ImageUploader";
import { LiveScanResult } from "@/components/scanner/LiveAICamera";
import { DetectedFoodList } from "@/components/scanner/DetectedFoodList";
import { NutritionReviewCard } from "@/components/scanner/NutritionReviewCard";
import { DetectedFoodItem } from "@/types/nutrition";
import { Button } from "@/components/ui/Button";
import { Modal } from "@/components/ui/Modal";
import {
  Sparkles,
  ShieldCheck,
  RefreshCw,
  AlertCircle,
  KeyRound,
  Radio,
  CheckCircle2,
} from "lucide-react";

const GEMINI_KEY_STORAGE = "nutritrack_gemini_api_key";

export default function MealScannerPage() {
  const router = useRouter();
  const [selectedImage, setSelectedImage] = useState<string | null>(null);
  const [fileInfo, setFileInfo] = useState<{ name: string; type: string } | undefined>();
  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [analysisError, setAnalysisError] = useState<string | null>(null);
  const [detectedItems, setDetectedItems] = useState<DetectedFoodItem[]>([]);
  const [analysisMeta, setAnalysisMeta] = useState<{
    provider?: string;
    model?: string;
    description?: string;
    mealTitle?: string;
    aiConfigured?: boolean;
  } | null>(null);

  const [geminiApiKey, setGeminiApiKey] = useState<string>("");
  const [serverKeyConfigured, setServerKeyConfigured] = useState<boolean>(false);
  const [isKeyModalOpen, setIsKeyModalOpen] = useState(false);
  const [keyDraft, setKeyDraft] = useState("");

  const checkAiStatus = useCallback(async (clientKey: string) => {
    try {
      const headers: Record<string, string> = {};
      if (clientKey.trim()) {
        headers["x-gemini-api-key"] = clientKey.trim();
      }
      const res = await fetch("/api/analyze-meal", { headers });
      if (res.ok) {
        const data = await res.json();
        setServerKeyConfigured(Boolean(data.serverConfigured));
      }
    } catch {
      // Ignore status probe error
    }
  }, []);

  useEffect(() => {
    let active = true;
    const savedKey =
      typeof window !== "undefined" ? localStorage.getItem(GEMINI_KEY_STORAGE) || "" : "";

    const headers: Record<string, string> = {};
    if (savedKey.trim()) {
      headers["x-gemini-api-key"] = savedKey.trim();
    }

    fetch("/api/analyze-meal", { headers })
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (!active) return;
        if (data) {
          setServerKeyConfigured(Boolean(data.serverConfigured));
        }
        setGeminiApiKey(savedKey);
        setKeyDraft(savedKey);
      })
      .catch(() => {
        if (!active) return;
        setGeminiApiKey(savedKey);
        setKeyDraft(savedKey);
      });

    return () => {
      active = false;
    };
  }, []);

  const isLiveAiConfigured = serverKeyConfigured || Boolean(geminiApiKey.trim());

  const analyzePhoto = useCallback(
    async (imageBase64: string, info?: { name: string; type: string }, keyOverride?: string) => {
      setIsAnalyzing(true);
      setAnalysisError(null);

      try {
        const activeKey = keyOverride !== undefined ? keyOverride : geminiApiKey;
        const headers: Record<string, string> = { "Content-Type": "application/json" };
        if (activeKey && activeKey.trim()) {
          headers["x-gemini-api-key"] = activeKey.trim();
        }

        const res = await fetch("/api/analyze-meal", {
          method: "POST",
          headers,
          body: JSON.stringify({
            imageBase64,
            mimeType: info?.type || "image/jpeg",
            fileName: info?.name || "meal_photo.jpg",
            mode: "photo",
          }),
        });

        const data = await res.json();

        if (!res.ok || !data.success) {
          throw new Error(data.error || "Failed to analyze meal photo.");
        }

        setDetectedItems(data.items || []);
        setAnalysisMeta({
          provider: data.provider,
          model: data.model,
          description: data.description,
          mealTitle: data.mealTitle,
          aiConfigured: data.aiConfigured,
        });
      } catch (err: unknown) {
        const error = err as Error;
        setAnalysisError(error.message || "An error occurred during vision analysis. Please retry.");
      } finally {
        setIsAnalyzing(false);
      }
    },
    [geminiApiKey]
  );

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

  const handleClearImage = () => {
    setSelectedImage(null);
    setFileInfo(undefined);
    setDetectedItems([]);
    setAnalysisError(null);
    setAnalysisMeta(null);
  };

  const handleSaveGeminiKey = () => {
    const trimmed = keyDraft.trim();
    if (typeof window !== "undefined") {
      if (trimmed) {
        localStorage.setItem(GEMINI_KEY_STORAGE, trimmed);
      } else {
        localStorage.removeItem(GEMINI_KEY_STORAGE);
      }
    }
    setGeminiApiKey(trimmed);
    setIsKeyModalOpen(false);
    checkAiStatus(trimmed);

    // If a photo is already loaded, immediately re-run direct identification with the new key
    if (selectedImage) {
      void analyzePhoto(selectedImage, fileInfo, trimmed);
    }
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
              <button
                type="button"
                onClick={() => setIsKeyModalOpen(true)}
                className={`inline-flex items-center gap-1.5 text-xs px-3 py-1.5 rounded-full font-semibold border transition-colors ${
                  isLiveAiConfigured
                    ? "text-[#15803D] bg-[#DCFCE7] border-[#BBF7D0] hover:bg-[#bbf7d0]/70"
                    : "text-[#92400E] bg-[#FEF3C7] border-[#FDE68A] hover:bg-[#fde68a]/70"
                }`}
              >
                {isLiveAiConfigured ? (
                  <>
                    <Radio className="w-3.5 h-3.5" />
                    <span>Live AI Ready</span>
                  </>
                ) : (
                  <>
                    <KeyRound className="w-3.5 h-3.5" />
                    <span>Connect Gemini Key</span>
                  </>
                )}
              </button>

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
            onClear={handleClearImage}
            isAnalyzing={isAnalyzing}
            geminiApiKey={geminiApiKey}
            onOpenKeyModal={() => setIsKeyModalOpen(true)}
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
              <div className="flex items-center gap-2">
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => setIsKeyModalOpen(true)}
                  leftIcon={<KeyRound className="w-3.5 h-3.5" />}
                >
                  API Key
                </Button>
                <Button
                  size="sm"
                  variant="danger"
                  onClick={() => selectedImage && analyzePhoto(selectedImage, fileInfo)}
                  leftIcon={<RefreshCw className="w-3.5 h-3.5" />}
                >
                  Retry
                </Button>
              </div>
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
                  className={`p-3 rounded-xl text-xs flex flex-wrap items-center justify-between gap-2 border ${
                    analysisMeta.provider === "gemini_vision"
                      ? "bg-[#E8F1E8]/70 border-[#d6e5d6] text-[#173F35]"
                      : "bg-[#FEF3C7]/60 border-[#FDE68A] text-[#92400E]"
                  }`}
                >
                  <div className="flex-1 min-w-0">
                    <strong>Detection Status:</strong> {analysisMeta.description}
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    {analysisMeta.provider !== "gemini_vision" && (
                      <button
                        type="button"
                        onClick={() => setIsKeyModalOpen(true)}
                        className="text-[11px] font-bold underline hover:opacity-80"
                      >
                        Enable Live AI
                      </button>
                    )}
                    <span className="text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded bg-white border border-[#d6e5d6] text-[#173F35]">
                      {analysisMeta.provider === "gemini_vision"
                        ? analysisMeta.model || "Gemini Vision"
                        : "Demo Fallback"}
                    </span>
                  </div>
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

      {/* Gemini API Key Modal */}
      <Modal
        isOpen={isKeyModalOpen}
        onClose={() => setIsKeyModalOpen(false)}
        title="Configure Direct Live AI (Gemini Vision)"
        description="Connect your Google Gemini API key so NutriTrack can directly identify food items from live camera frames and photos."
        maxWidth="md"
      >
        <div className="space-y-4">
          {serverKeyConfigured && (
            <div className="p-3 rounded-xl bg-[#DCFCE7] border border-[#BBF7D0] text-xs text-[#15803D] flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 shrink-0" />
              <span>
                A server-side <code>GEMINI_API_KEY</code> is active. You can still enter an optional personal key override below.
              </span>
            </div>
          )}

          <div>
            <label className="block text-xs font-semibold text-[#202B25] mb-1.5">
              Google Gemini API Key
            </label>
            <input
              type="password"
              value={keyDraft}
              onChange={(e) => setKeyDraft(e.target.value)}
              placeholder="AIza..."
              className="w-full px-3 py-2 rounded-xl border border-[#dbe2d8] text-sm focus:outline-none focus:ring-2 focus:ring-[#173F35]"
            />
            <p className="text-[11px] text-[#78847C] mt-1.5">
              Stored locally in your browser (<code>localStorage</code>) and sent only to your{" "}
              <code>/api/analyze-meal</code> route. Alternatively, set{" "}
              <code>GEMINI_API_KEY</code> in <code>.env.local</code>.
            </p>
          </div>

          <div className="flex justify-between items-center pt-2">
            {geminiApiKey ? (
              <Button
                variant="ghost"
                size="sm"
                className="text-[#D94841]"
                onClick={() => {
                  setKeyDraft("");
                  if (typeof window !== "undefined") {
                    localStorage.removeItem(GEMINI_KEY_STORAGE);
                  }
                  setGeminiApiKey("");
                  setIsKeyModalOpen(false);
                  checkAiStatus("");
                }}
              >
                Clear Saved Key
              </Button>
            ) : (
              <span />
            )}

            <div className="flex gap-2">
              <Button variant="outline" size="sm" onClick={() => setIsKeyModalOpen(false)}>
                Cancel
              </Button>
              <Button variant="primary" size="sm" onClick={handleSaveGeminiKey}>
                Save & Activate Live AI
              </Button>
            </div>
          </div>
        </div>
      </Modal>
    </AppShell>
  );
}
