/**
 * Browser-only: shrink a photo before upload so phone pictures (often 4–8 MB) upload quickly.
 * Scales the longest side down to `maxSize` and re-encodes as JPEG; PNGs with transparency
 * stay PNG. Falls back to the original file when the browser can't decode it.
 */
export const PHOTO_MAX_SIZE = 1600;
export const ACCEPTED_PHOTO_TYPES = ["image/jpeg", "image/png", "image/webp"];

/** Longest side ≤ max, keeping the aspect ratio. */
export function fitWithin(width: number, height: number, max = PHOTO_MAX_SIZE) {
  const scale = Math.min(1, max / Math.max(width, height));
  return { width: Math.round(width * scale), height: Math.round(height * scale) };
}

function hasTransparency(ctx: CanvasRenderingContext2D, width: number, height: number) {
  const { data } = ctx.getImageData(0, 0, width, height);
  for (let i = 3; i < data.length; i += 4 * 16) if (data[i]! < 255) return true;
  return false;
}

export async function shrinkPhoto(file: File, maxSize = PHOTO_MAX_SIZE): Promise<Blob> {
  let bitmap: ImageBitmap;
  try {
    bitmap = await createImageBitmap(file, { imageOrientation: "from-image" });
  } catch {
    return file; // Unsupported format: let the server decide.
  }
  const { width, height } = fitWithin(bitmap.width, bitmap.height, maxSize);
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d");
  if (!ctx) return file;
  ctx.drawImage(bitmap, 0, 0, width, height);
  bitmap.close();
  const keepPng = file.type === "image/png" && hasTransparency(ctx, width, height);
  const blob = await new Promise<Blob | null>((resolve) =>
    canvas.toBlob(resolve, keepPng ? "image/png" : "image/jpeg", 0.85),
  );
  // Keep the original when re-encoding didn't help (already small).
  return blob && blob.size < file.size ? blob : file;
}
