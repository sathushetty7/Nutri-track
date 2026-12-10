"use client";

import React, { useRef, useState, useEffect, useCallback } from "react";
import { DetectedFoodItem } from "@/types/nutrition";
import { Button } from "../ui/Button";
import { Barcode, Search, X, AlertCircle, Camera, Loader2 } from "lucide-react";

export interface BarcodeScanResult {
  barcode: string;
  imageUrl?: string;
  item: DetectedFoodItem;
}

interface BarcodeScannerProps {
  onBarcodeResult: (result: BarcodeScanResult) => void;
  onCancel: () => void;
}

interface DetectedBarcode {
  rawValue?: string;
}

interface BarcodeDetectorLike {
  detect: (source: HTMLVideoElement) => Promise<DetectedBarcode[]>;
}

export function BarcodeScanner({ onBarcodeResult, onCancel }: BarcodeScannerProps) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const isLookingUpRef = useRef(false);

  const [manualCode, setManualCode] = useState("");
  const [isLookingUp, setIsLookingUp] = useState(false);
  const [lookupError, setLookupError] = useState<string | null>(null);
  const [cameraSupported] = useState(
    () => typeof window !== "undefined" && "BarcodeDetector" in window
  );
  const [cameraActive, setCameraActive] = useState(false);
  const [cameraNote, setCameraNote] = useState<string | null>(null);

  const stopStream = useCallback(() => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    setCameraActive(false);
  }, []);

  const lookupBarcode = useCallback(
    async (rawCode: string) => {
      const cleaned = rawCode.replace(/[^0-9]/g, "");
      if (cleaned.length < 6) {
        setLookupError("Enter at least 6 barcode digits.");
        return;
      }
      if (isLookingUpRef.current) return;

      isLookingUpRef.current = true;
      setIsLookingUp(true);
      setLookupError(null);

      try {
        const res = await fetch(`/api/barcode?code=${encodeURIComponent(cleaned)}`);
        const data = await res.json();
        if (!res.ok || !data.success || !data.item) {
          throw new Error(data.error || "Product not found for this barcode.");
        }

        stopStream();
        onBarcodeResult({
          barcode: data.barcode,
          imageUrl: data.imageUrl,
          item: data.item,
        });
      } catch (err: unknown) {
        const error = err as Error;
        setLookupError(error.message || "Barcode lookup failed.");
      } finally {
        isLookingUpRef.current = false;
        setIsLookingUp(false);
      }
    },
    [onBarcodeResult, stopStream]
  );

  const startCameraScan = useCallback(async () => {
    stopStream();
    setLookupError(null);
    setCameraNote(null);

    if (!navigator.mediaDevices?.getUserMedia) {
      setCameraNote("Camera unavailable here — enter the barcode digits below.");
      return;
    }

    try {
      const mediaStream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: { ideal: "environment" }, width: { ideal: 1280 }, height: { ideal: 720 } },
        audio: false,
      });
      streamRef.current = mediaStream;
      if (videoRef.current) {
        videoRef.current.srcObject = mediaStream;
      }
      setCameraActive(true);
    } catch {
      setCameraNote("Camera permission denied or unavailable. Enter barcode digits below.");
    }
  }, [stopStream]);

  useEffect(() => {
    if (!cameraActive || !cameraSupported) return;

    const DetectorCtor = (
      window as unknown as {
        BarcodeDetector?: new (opts: { formats: string[] }) => BarcodeDetectorLike;
      }
    ).BarcodeDetector;

    if (!DetectorCtor) return;

    const detector = new DetectorCtor({
      formats: ["ean_13", "ean_8", "upc_a", "upc_e", "code_128", "code_39"],
    });

    const interval = setInterval(async () => {
      const video = videoRef.current;
      if (!video || video.readyState < 2 || isLookingUpRef.current) return;
      try {
        const codes = await detector.detect(video);
        const firstCode = codes.find((c) => c.rawValue)?.rawValue;
        if (firstCode) {
          setManualCode(firstCode);
          void lookupBarcode(firstCode);
        }
      } catch {
        // Ignore transient frame detection errors
      }
    }, 650);

    return () => clearInterval(interval);
  }, [cameraActive, cameraSupported, lookupBarcode]);

  useEffect(() => {
    return () => stopStream();
  }, [stopStream]);

  return (
    <div className="bg-[#0F1F1A] rounded-2xl p-5 text-white border border-[#245B48] space-y-4">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2">
          <Barcode className="w-5 h-5 text-emerald-300" />
          <div>
            <h4 className="font-bold text-sm">Packaged Food Barcode Scanner</h4>
            <p className="text-[11px] text-emerald-100/75">
              Fetches exact label macros from Open Food Facts (no API key needed)
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={() => {
            stopStream();
            onCancel();
          }}
          className="p-2 rounded-lg bg-white/10 hover:bg-white/20 text-white transition-colors"
          aria-label="Close barcode scanner"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      {/* Live Barcode Camera Viewfinder (when started) */}
      {cameraActive && (
        <div className="relative w-full max-w-lg mx-auto aspect-4/3 rounded-xl overflow-hidden bg-black border border-white/20">
          <video ref={videoRef} autoPlay playsInline muted className="w-full h-full object-cover" />
          <div className="pointer-events-none absolute inset-x-8 top-1/2 -translate-y-1/2 h-24 border-2 border-emerald-400/70 rounded-xl flex items-center justify-center">
            <div className="w-full h-0.5 bg-emerald-400/80 animate-pulse" />
          </div>
          <div className="absolute bottom-2.5 left-3 right-3 text-center text-[11px] bg-black/65 px-3 py-1.5 rounded-lg text-emerald-200">
            {isLookingUp ? "Looking up product nutrition..." : "Align barcode inside the green frame"}
          </div>
        </div>
      )}

      {/* Manual / Instant Barcode Entry */}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          void lookupBarcode(manualCode);
        }}
        className="flex flex-col sm:flex-row gap-2.5"
      >
        <div className="relative flex-1">
          <Barcode className="w-4 h-4 text-gray-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            inputMode="numeric"
            value={manualCode}
            onChange={(e) => setManualCode(e.target.value)}
            placeholder="Enter barcode digits (e.g. 3017620422003 or 8901058851349)"
            className="w-full pl-9 pr-4 py-2.5 rounded-xl bg-white/10 border border-white/20 text-sm text-white placeholder:text-gray-400 focus:outline-none focus:ring-2 focus:ring-emerald-400"
          />
        </div>

        <Button
          type="submit"
          variant="primary"
          size="md"
          disabled={isLookingUp || !manualCode.trim()}
          leftIcon={
            isLookingUp ? <Loader2 className="w-4 h-4 animate-spin" /> : <Search className="w-4 h-4" />
          }
          className="bg-emerald-600 hover:bg-emerald-500 text-white"
        >
          Look Up Barcode
        </Button>

        {cameraSupported && !cameraActive && (
          <Button
            type="button"
            variant="secondary"
            size="md"
            onClick={startCameraScan}
            leftIcon={<Camera className="w-4 h-4" />}
          >
            Scan with Camera
          </Button>
        )}
      </form>

      {cameraNote && (
        <p className="text-xs text-amber-300 flex items-center gap-1.5">
          <AlertCircle className="w-3.5 h-3.5 shrink-0" />
          <span>{cameraNote}</span>
        </p>
      )}

      {lookupError && (
        <div className="p-3 rounded-xl bg-red-500/20 border border-red-400/30 text-xs text-red-200 flex items-center gap-2">
          <AlertCircle className="w-4 h-4 shrink-0" />
          <span>{lookupError}</span>
        </div>
      )}
    </div>
  );
}
