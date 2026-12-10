export function formatGrams(value: number) {
  return `${value}g`;
}

/**
 * Formats a Date object as YYYY-MM-DD in the user's local timezone (avoids UTC midnight shifts).
 */
export function formatLocalDateString(date: Date = new Date()): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

/**
 * Shifts a YYYY-MM-DD local date string by deltaDays and returns a YYYY-MM-DD string.
 */
export function shiftLocalDate(dateStr: string, deltaDays: number): string {
  const date = new Date(`${dateStr}T00:00:00`);
  date.setDate(date.getDate() + deltaDays);
  return formatLocalDateString(date);
}

/**
 * Downscales a base64 image data URL into a lightweight JPEG thumbnail so saved meal
 * records stay compact and don't exhaust localStorage quota.
 */
export async function compressImageDataUrl(
  dataUrl: string,
  maxDimension = 480,
  quality = 0.72
): Promise<string> {
  if (typeof window === "undefined" || !dataUrl.startsWith("data:image/")) {
    return dataUrl;
  }

  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => {
      const scale = Math.min(1, maxDimension / Math.max(img.width || 1, img.height || 1));
      const width = Math.max(1, Math.round(img.width * scale));
      const height = Math.max(1, Math.round(img.height * scale));
      const canvas = document.createElement("canvas");
      canvas.width = width;
      canvas.height = height;
      const ctx = canvas.getContext("2d");
      if (!ctx) {
        resolve(dataUrl);
        return;
      }
      ctx.drawImage(img, 0, 0, width, height);
      try {
        resolve(canvas.toDataURL("image/jpeg", quality));
      } catch {
        resolve(dataUrl);
      }
    };
    img.onerror = () => resolve(dataUrl);
    img.src = dataUrl;
  });
}
