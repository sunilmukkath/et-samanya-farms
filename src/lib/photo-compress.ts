"use client";

/**
 * Shrink a phone photo before it leaves the phone. A 4 MB camera photo becomes
 * roughly 150–300 KB, so it sends on a weak signal and fits the upload limit.
 * Anything that is not an image, or that the browser cannot decode, is returned as is.
 */
export async function compressPhoto(file: File, maxSide = 1600, quality = 0.72): Promise<File> {
  if (!file.type.startsWith("image/") || typeof document === "undefined") return file;
  if (file.size < 350_000) return file;
  try {
    const bitmap = await loadBitmap(file);
    const scale = Math.min(1, maxSide / Math.max(bitmap.width, bitmap.height));
    const width = Math.max(1, Math.round(bitmap.width * scale));
    const height = Math.max(1, Math.round(bitmap.height * scale));
    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext("2d");
    if (!ctx) return file;
    ctx.drawImage(bitmap, 0, 0, width, height);
    if ("close" in bitmap && typeof bitmap.close === "function") bitmap.close();
    const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/jpeg", quality));
    if (!blob || blob.size >= file.size) return file;
    const name = file.name.replace(/\.[^.]+$/, "") || "photo";
    return new File([blob], `${name}.jpg`, { type: "image/jpeg", lastModified: Date.now() });
  } catch {
    return file;
  }
}

async function loadBitmap(file: File): Promise<ImageBitmap | HTMLImageElement> {
  if (typeof createImageBitmap === "function") {
    try {
      return await createImageBitmap(file, { imageOrientation: "from-image" });
    } catch {
      /* fall back to an <img> */
    }
  }
  const url = URL.createObjectURL(file);
  try {
    const img = new Image();
    img.decoding = "async";
    img.src = url;
    await img.decode();
    return img;
  } finally {
    URL.revokeObjectURL(url);
  }
}

/** Replace every photo in a form with a smaller copy. */
export async function compressFormPhotos(form: FormData, keys = ["photo", "photos"]) {
  for (const key of keys) {
    const files = form.getAll(key).filter((value): value is File => value instanceof File && value.size > 0);
    if (!files.length) continue;
    form.delete(key);
    for (const file of files) form.append(key, await compressPhoto(file));
  }
  return form;
}
