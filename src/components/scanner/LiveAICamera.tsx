"use client";

import React, { useRef, useState, useEffect, useCallback } from "react";
import { DetectedFoodItem } from "@/types/nutrition";
import { Button } from "../ui/Button";
import {
  Sparkles,
  X,
  RefreshCw,
  AlertCircle,
  Pause,
  Play,
  CheckCircle2,
  KeyRound,
  SwitchCamera,
  ScanLine,
} from "lucide-react";

export interface LiveScanResult {
  imageBase64: string;
  items: DetectedFoodItem[];
  provider: string;
  model?: string;
  description: string;
  mealTitle?: string;
}

interface LiveAICameraProps {
  geminiApiKey?: string;
  onOpenKeyModal: () => void;
  onLockResult: (result: LiveScanResult) => void;
  onCancel: () => void;
}

export function LiveAICamera({
  geminiApiKey,
  onOpenKeyModal,
  onLockResult,
  onCancel,
}: LiveAICameraProps) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const isScanningRef = useRef(false);
  const abortControllerRef = useRef<AbortController | null>(null);

  const [facingMode, setFacingMode] = useState<"environment" | "user">("environment");
  const [isInitializing, setIsInitializing] = useState(true);
  const [cameraError, setCameraError] = useState<string | null>(null);

  const [userPaused, setUserPaused] = useState(false);
  const [isScanning, setIsScanning] = useState(false);
  const [missingKey, setMissingKey] = useState(false);
  const [scanError, setScanError] = useState<string | null>(null);

  const effectiveMissingKey = missingKey && !geminiApiKey?.trim();
  const isAutoLive = !userPaused && !effectiveMissingKey;

  const [liveItems, setLiveItems] = useState<DetectedFoodItem[]>([]);
  const [liveMeta, setLiveMeta] = useState<{
    description?: string;
    mealTitle?: string;
    provider?: string;
    model?: string;
    lastFrame?: string;
    updatedAt?: string;
  } | null>(null);

  const stopStream = useCallback(() => {
    if (abortControllerRef.current) {
      abortControllerRef.current.abort();
      abortControllerRef.current = null;
    }
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((track) => track.stop());
      streamRef.current = null;
    }
  }, []);

  const connectCamera = useCallback(
    async (mode: "environment" | "user", isCancelled?: () => boolean) => {
      stopStream();

      try {
        if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
          throw new Error("Camera API is not supported in this browser environment.");
        }

        const mediaStream = await navigator.mediaDevices.getUserMedia({
          video: {
            facingMode: { ideal: mode },
            width: { ideal: 1280 },
            height: { ideal: 720 },
          },
          audio: false,
        });

        if (isCancelled?.()) {
          mediaStream.getTracks().forEach((track) => track.stop());
          return;
        }

        streamRef.current = mediaStream;
        if (videoRef.current) {
          videoRef.current.srcObject = mediaStream;
        }
        setCameraError(null);
        setIsInitializing(false);
      } catch (err: unknown) {
        if (isCancelled?.()) return;
        const error = err as Error;
        setCameraError(
          error.message ||
            "Unable to access device camera. Check browser permissions or upload a photo instead."
        );
        setIsInitializing(false);
      }
    },
    [stopStream]
  );

  const handleRetryCamera = useCallback(() => {
    setIsInitializing(true);
    setCameraError(null);
    void connectCamera(facingMode);
  }, [connectCamera, facingMode]);

  useEffect(() => {
    let cancelled = false;

    const init = async () => {
      stopStream();
      try {
        if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
          throw new Error("Camera API is not supported in this browser environment.");
        }
        const mediaStream = await navigator.mediaDevices.getUserMedia({
          video: {
            facingMode: { ideal: facingMode },
            width: { ideal: 1280 },
            height: { ideal: 720 },
          },
          audio: false,
        });
        if (cancelled) {
          mediaStream.getTracks().forEach((track) => track.stop());
          return;
        }
        streamRef.current = mediaStream;
        if (videoRef.current) {
          videoRef.current.srcObject = mediaStream;
        }
        setCameraError(null);
        setIsInitializing(false);
      } catch (err: unknown) {
        if (cancelled) return;
        const error = err as Error;
        setCameraError(
          error.message ||
            "Unable to access device camera. Check browser permissions or upload a photo instead."
        );
        setIsInitializing(false);
      }
    };

    void init();
    return () => {
      cancelled = true;
      stopStream();
    };
  }, [facingMode, stopStream]);

  const captureFrameBase64 = useCallback((): string | null => {
    const video = videoRef.current;
    if (!video || video.readyState < 2 || !video.videoWidth || !video.videoHeight) {
      return null;
    }

    const maxWidth = 768;
    const scale = Math.min(1, maxWidth / video.videoWidth);
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(video.videoWidth * scale);
    canvas.height = Math.round(video.videoHeight * scale);

    const ctx = canvas.getContext("2d");
    if (!ctx) return null;
    ctx.drawImage(video, 0, 0, canvas.width, canvas.height);

    return canvas.toDataURL("image/jpeg", 0.78);
  }, []);

  const scanCurrentFrame = useCallback(async () => {
    if (isScanningRef.current || isInitializing || cameraError) return;

    const frameBase64 = captureFrameBase64();
    if (!frameBase64) return;

    isScanningRef.current = true;
    setIsScanning(true);
    setScanError(null);

    const controller = new AbortController();
    abortControllerRef.current = controller;

    try {
      const headers: Record<string, string> = { "Content-Type": "application/json" };
      if (geminiApiKey && geminiApiKey.trim()) {
        headers["x-gemini-api-key"] = geminiApiKey.trim();
      }

      const res = await fetch("/api/analyze-meal", {
        method: "POST",
        headers,
        signal: controller.signal,
        body: JSON.stringify({
          imageBase64: frameBase64,
          mimeType: "image/jpeg",
          fileName: "live_camera_frame.jpg",
          mode: "live",
        }),
      });

      const data = await res.json();

      if (!res.ok || !data.success) {
        if (data?.code === "MISSING_API_KEY") {
          setMissingKey(true);
          return;
        }
        throw new Error(data?.error || "Live AI scan failed.");
      }

      setMissingKey(false);
      setLiveItems(data.items || []);
      setLiveMeta({
        description: data.description,
        mealTitle: data.mealTitle,
        provider: data.provider,
        model: data.model,
        lastFrame: frameBase64,
        updatedAt: new Date().toLocaleTimeString([], {
          hour: "2-digit",
          minute: "2-digit",
          second: "2-digit",
        }),
      });
    } catch (err: unknown) {
      if ((err as Error)?.name === "AbortError") return;
      const error = err as Error;
      setScanError(error.message || "Live vision request failed.");
    } finally {
      isScanningRef.current = false;
      setIsScanning(false);
    }
  }, [cameraError, captureFrameBase64, geminiApiKey, isInitializing]);

  // Live continuous AI scan loop (every 3 seconds when enabled)
  useEffect(() => {
    if (!isAutoLive || isInitializing || cameraError || effectiveMissingKey) return;

    const initialTimer = setTimeout(() => {
      scanCurrentFrame();
    }, 900);

    const interval = setInterval(() => {
      scanCurrentFrame();
    }, 3000);

    return () => {
      clearTimeout(initialTimer);
      clearInterval(interval);
    };
  }, [isAutoLive, isInitializing, cameraError, effectiveMissingKey, scanCurrentFrame]);

  const handleLockAndReview = () => {
    const frame = captureFrameBase64() || liveMeta?.lastFrame;
    if (!frame) return;

    stopStream();
    onLockResult({
      imageBase64: frame,
      items: liveItems,
      provider: liveMeta?.provider || "gemini_vision",
      model: liveMeta?.model,
      description: liveMeta?.description || "Identified via Live AI Camera",
      mealTitle: liveMeta?.mealTitle,
    });
  };

  const liveCalories = liveItems.reduce((sum, item) => sum + item.calories, 0);

  return (
    <div className="bg-[#0F1F1A] rounded-2xl p-4 sm:p-5 text-white relative overflow-hidden border border-[#245B48]">
      {/* Top Bar */}
      <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
        <div className="flex items-center gap-2">
          <span
            className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-bold tracking-wide uppercase ${
              isAutoLive && !effectiveMissingKey && !cameraError
                ? "bg-emerald-500/20 text-emerald-300 border border-emerald-400/40"
                : "bg-white/10 text-gray-300 border border-white/15"
            }`}
          >
            <span
              className={`w-2 h-2 rounded-full ${
                isAutoLive && !effectiveMissingKey && !cameraError
                  ? "bg-emerald-400 animate-pulse"
                  : "bg-gray-400"
              }`}
            />
            {isScanning ? "Live AI Identifying..." : isAutoLive ? "Live AI Active" : "Live AI Paused"}
          </span>

          {liveMeta?.model && (
            <span className="text-[11px] text-emerald-200/80 hidden sm:inline">
              {liveMeta.model}
            </span>
          )}
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => {
              setIsInitializing(true);
              setFacingMode((prev) => (prev === "environment" ? "user" : "environment"));
            }}
            className="p-2 rounded-lg bg-white/10 hover:bg-white/20 text-white transition-colors"
            title="Switch camera"
            aria-label="Switch camera"
          >
            <SwitchCamera className="w-4 h-4" />
          </button>

          <button
            type="button"
            onClick={() => {
              stopStream();
              onCancel();
            }}
            className="p-2 rounded-lg bg-white/10 hover:bg-white/20 text-white transition-colors"
            title="Close Live AI"
            aria-label="Close Live AI"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      </div>

      {cameraError ? (
        <div className="p-8 text-center max-w-md mx-auto">
          <AlertCircle className="w-10 h-10 text-amber-400 mx-auto mb-3" />
          <h4 className="font-bold text-base mb-1">Camera Unavailable</h4>
          <p className="text-xs text-gray-300 mb-5">{cameraError}</p>
          <div className="flex gap-2 justify-center">
            <Button
              size="sm"
              variant="outline"
              onClick={handleRetryCamera}
              leftIcon={<RefreshCw className="w-3.5 h-3.5" />}
            >
              Retry Camera
            </Button>
            <Button size="sm" variant="secondary" onClick={onCancel}>
              Back to Upload
            </Button>
          </div>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-stretch">
          {/* Live Viewfinder */}
          <div className="lg:col-span-7 relative rounded-xl overflow-hidden bg-black aspect-4/3 border border-white/15 flex items-center justify-center">
            {isInitializing && (
              <p className="text-xs text-emerald-200 animate-pulse">
                Starting Live AI viewfinder...
              </p>
            )}
            <video
              ref={videoRef}
              autoPlay
              playsInline
              muted
              className="w-full h-full object-cover"
            />

            {/* Subtle targeting frame */}
            {!isInitializing && (
              <div className="pointer-events-none absolute inset-4 border border-emerald-400/30 rounded-xl">
                <div className="absolute top-0 left-0 w-5 h-5 border-t-2 border-l-2 border-emerald-400 rounded-tl-lg" />
                <div className="absolute top-0 right-0 w-5 h-5 border-t-2 border-r-2 border-emerald-400 rounded-tr-lg" />
                <div className="absolute bottom-0 left-0 w-5 h-5 border-b-2 border-l-2 border-emerald-400 rounded-bl-lg" />
                <div className="absolute bottom-0 right-0 w-5 h-5 border-b-2 border-r-2 border-emerald-400 rounded-br-lg" />
              </div>
            )}

            {/* Missing API Key Overlay */}
            {effectiveMissingKey && (
              <div className="absolute inset-0 bg-black/80 backdrop-blur-xs flex flex-col items-center justify-center p-6 text-center">
                <KeyRound className="w-9 h-9 text-amber-400 mb-2.5" />
                <h4 className="font-bold text-sm text-white mb-1">
                  Connect Gemini API Key for Live AI
                </h4>
                <p className="text-xs text-gray-300 max-w-xs mb-4">
                  Live camera identification streams frames directly to Gemini Vision so it can recognize real foods in real time.
                </p>
                <Button
                  size="sm"
                  variant="primary"
                  onClick={onOpenKeyModal}
                  leftIcon={<KeyRound className="w-3.5 h-3.5" />}
                  className="bg-emerald-600 hover:bg-emerald-500"
                >
                  Enter Gemini API Key
                </Button>
              </div>
            )}

            {/* Bottom status bar inside viewfinder */}
            {!isInitializing && !effectiveMissingKey && (
              <div className="absolute bottom-3 left-3 right-3 flex items-center justify-between gap-2 bg-black/65 backdrop-blur-xs px-3 py-2 rounded-lg text-[11px] border border-white/10">
                <span className="truncate text-gray-200">
                  {liveMeta?.description || "Point camera at your meal — AI identifies items automatically"}
                </span>
                {liveMeta?.updatedAt && (
                  <span className="text-emerald-300 shrink-0 font-mono">{liveMeta.updatedAt}</span>
                )}
              </div>
            )}
          </div>

          {/* Live Identification Feed Panel */}
          <div className="lg:col-span-5 bg-white/5 rounded-xl border border-white/10 p-4 flex flex-col justify-between gap-4">
            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <Sparkles className="w-4 h-4 text-emerald-400" />
                  <h4 className="font-bold text-sm text-white">
                    Live Detected Items ({liveItems.length})
                  </h4>
                </div>
                {liveItems.length > 0 && (
                  <span className="text-xs font-bold text-emerald-300 bg-emerald-500/20 px-2 py-0.5 rounded-full">
                    ~{liveCalories} kcal
                  </span>
                )}
              </div>

              {scanError && (
                <div className="p-2.5 rounded-lg bg-red-500/20 border border-red-400/30 text-[11px] text-red-200 flex items-start gap-2">
                  <AlertCircle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                  <span>{scanError}</span>
                </div>
              )}

              {liveItems.length === 0 ? (
                <div className="py-8 px-3 text-center border border-dashed border-white/15 rounded-xl text-xs text-gray-300">
                  {isScanning ? (
                    <span className="inline-flex items-center gap-2 text-emerald-300">
                      <ScanLine className="w-4 h-4 animate-pulse" />
                      Identifying food items in view...
                    </span>
                  ) : (
                    "Hold your food steady in the camera frame. Detected items and calories will appear here live."
                  )}
                </div>
              ) : (
                <div className="space-y-2 max-h-56 overflow-y-auto pr-1">
                  {liveItems.map((item) => (
                    <div
                      key={item.id}
                      className="p-2.5 rounded-lg bg-white/10 border border-white/10 flex items-center justify-between gap-2"
                    >
                      <div className="min-w-0">
                        <p className="text-xs font-bold text-white truncate">{item.foodName}</p>
                        <p className="text-[11px] text-gray-300">
                          {item.weightGrams}g • P {item.protein}g • C {item.carbohydrates}g • F {item.fat}g
                        </p>
                      </div>
                      <div className="text-right shrink-0">
                        <span className="block text-xs font-bold text-emerald-300">
                          {item.calories} kcal
                        </span>
                        {item.confidenceScore && (
                          <span className="text-[10px] text-gray-400">
                            {Math.round(item.confidenceScore * 100)}% match
                          </span>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Live Action Controls */}
            <div className="space-y-2 pt-2 border-t border-white/10">
              <div className="flex items-center gap-2">
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => setUserPaused((prev) => !prev)}
                  leftIcon={isAutoLive ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
                  className="flex-1 bg-white/10 border-white/20 text-white hover:bg-white/20"
                >
                  {isAutoLive ? "Pause Live" : "Resume Live"}
                </Button>

                <Button
                  size="sm"
                  variant="secondary"
                  onClick={scanCurrentFrame}
                  disabled={isScanning || isInitializing}
                  leftIcon={<ScanLine className="w-3.5 h-3.5" />}
                  className="flex-1"
                >
                  {isScanning ? "Scanning..." : "Scan Now"}
                </Button>
              </div>

              <Button
                size="md"
                variant="primary"
                onClick={handleLockAndReview}
                disabled={liveItems.length === 0 || isInitializing}
                leftIcon={<CheckCircle2 className="w-4 h-4" />}
                className="w-full bg-emerald-600 hover:bg-emerald-500 text-white"
              >
                Use Detected Meal ({liveItems.length} items)
              </Button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
