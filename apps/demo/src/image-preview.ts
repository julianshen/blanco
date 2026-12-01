import { ASSET_PREVIEW_MAX_EDGE } from "@blanco/model";

function encode(canvas: HTMLCanvasElement, type: string): Promise<Blob | null> {
  return new Promise((resolve) => {
    canvas.toBlob((blob) => {
      resolve(blob);
    }, type);
  });
}

/** Re-encode through a canvas so the preview never carries the original bytes or metadata. */
export async function makeImagePreview(file: Blob): Promise<Blob> {
  const bitmap = await createImageBitmap(file);
  try {
    if (bitmap.width <= 0 || bitmap.height <= 0) throw new Error("The image has no pixels");
    const scale = Math.min(1, ASSET_PREVIEW_MAX_EDGE / Math.max(bitmap.width, bitmap.height));
    const width = Math.max(1, Math.round(bitmap.width * scale));
    const height = Math.max(1, Math.round(bitmap.height * scale));
    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    const context = canvas.getContext("2d");
    if (!context) throw new Error("The image preview canvas is unavailable");
    context.drawImage(bitmap, 0, 0, width, height);
    const webp = await encode(canvas, "image/webp");
    if (webp?.type === "image/webp") return webp;
    const png = await encode(canvas, "image/png");
    if (!png) throw new Error("The image preview could not be encoded");
    return png;
  } finally {
    bitmap.close();
  }
}
