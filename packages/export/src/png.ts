import type { Id, ProblemCode, Result, Scene } from "@blanco/model";
import { imageAssetId } from "./svg";

/** [draft] Provisional PNG export limits (pixels per side and total pixel area). */
export const PNG_MAX_SIDE_PX = 16_384;
/** [draft] Provisional iOS Safari canvas area limit (~64 MB RGBA). */
export const PNG_WARN_PIXELS = 16_777_216;
/** [draft] Provisional Chromium canvas area limit (~1 GB RGBA). */
export const PNG_MAX_PIXELS = 268_435_456;

export interface PngSizeInfo {
  readonly width: number;
  readonly height: number;
  readonly pixels: number;
  readonly megaBytes: number;
  readonly overWarn: boolean;
  readonly overRefuse: boolean;
  readonly refuseReason: string | undefined;
}

/** [draft] Compute scaled PNG dimensions, estimated RGBA memory, and limit status. */
export function pngSizeInfo(width: number, height: number, scale = 2): PngSizeInfo {
  const w = Math.ceil(width * scale);
  const h = Math.ceil(height * scale);
  const pixels = w * h;
  const megaBytes = Math.max(1, Math.round((pixels * 4) / (1024 * 1024)));
  const overSide = w > PNG_MAX_SIDE_PX || h > PNG_MAX_SIDE_PX;
  const overArea = pixels > PNG_MAX_PIXELS;
  const refuseReason = overSide
    ? `PNG would be ${w.toLocaleString("en-US")} × ${h.toLocaleString("en-US")} px. The limit is ${PNG_MAX_SIDE_PX.toLocaleString("en-US")} px per side.`
    : overArea
      ? `PNG would be ${w.toLocaleString("en-US")} × ${h.toLocaleString("en-US")} px (${pixels.toLocaleString("en-US")} px). The limit is ${PNG_MAX_PIXELS.toLocaleString("en-US")} px.`
      : undefined;
  return {
    width: w,
    height: h,
    pixels,
    megaBytes,
    overWarn: pixels > PNG_WARN_PIXELS,
    overRefuse: overSide || overArea,
    refuseReason,
  };
}

export interface PngExportRequest {
  readonly svg: string;
  readonly width: number;
  readonly height: number;
  readonly scale?: number;
}

function failure(code: ProblemCode, message: string): Result<never> {
  return { ok: false, problem: { code, message, requestId: "png-export", retryable: false } };
}

/** Rasterize document-only SVG. [draft] Scale defaults to 2 and fractional pixels round up. */
export async function exportPng({
  svg,
  width,
  height,
  scale = 2,
}: PngExportRequest): Promise<Result<Blob>> {
  if (![width, height, scale].every((n) => Number.isFinite(n) && n > 0))
    return failure("VALIDATION", "PNG dimensions and scale must be finite and positive");
  const size = pngSizeInfo(width, height, scale);
  const { width: w, height: h, refuseReason } = size;
  if (size.overRefuse && refuseReason) return failure("TOO_LARGE", refuseReason);

  let url: string | undefined;
  let canvas: HTMLCanvasElement | undefined;
  try {
    const xml = new DOMParser().parseFromString(svg, "image/svg+xml");
    const root = xml.documentElement;
    if (
      root.localName !== "svg" ||
      root.namespaceURI !== "http://www.w3.org/2000/svg" ||
      xml.querySelector("parsererror")
    )
      return failure("VALIDATION", "Invalid SVG for PNG export");

    root.setAttribute("width", String(w));
    root.setAttribute("height", String(h));
    url = URL.createObjectURL(
      new Blob([new XMLSerializer().serializeToString(root)], { type: "image/svg+xml" }),
    );
    const image = new Image();
    image.src = url;
    await image.decode();
    canvas = document.createElement("canvas");
    canvas.width = w;
    canvas.height = h;
    const context = canvas.getContext("2d");
    if (!context) return failure("UNAVAILABLE", "A 2D canvas is unavailable");
    context.drawImage(image, 0, 0, w, h);
    const surface = canvas;
    const blob = await new Promise<Blob | null>((resolve) => {
      surface.toBlob(resolve, "image/png");
    });
    return blob
      ? { ok: true, value: blob }
      : failure("UNAVAILABLE", "The browser could not encode this PNG");
  } catch {
    return failure("UNAVAILABLE", "The browser could not rasterize this SVG");
  } finally {
    if (url !== undefined) URL.revokeObjectURL(url);
    if (canvas) {
      canvas.width = 0;
      canvas.height = 0;
    }
  }
}

function imageDataUrl(blob: Blob): Promise<string | undefined> {
  return new Promise((resolve) => {
    const reader = new FileReader();
    reader.onload = () => {
      resolve(typeof reader.result === "string" ? reader.result : undefined);
    };
    reader.onerror = reader.onabort = () => {
      resolve(undefined);
    };
    reader.readAsDataURL(blob);
  });
}

/** Read each referenced image once. Unavailable reads stay absent for SVG fallback reporting. */
export async function readSvgImages(
  scene: Pick<Scene, "nodes" | "assets">,
  read: (id: Id) => Promise<Result<Blob>>,
): Promise<ReadonlyMap<Id, string>> {
  const assets = new Map(scene.assets.map((asset) => [asset.id, asset]));
  const ids = new Set(scene.nodes.map(imageAssetId));
  const sources = new Map<Id, string>();
  for (const id of ids) {
    if (id === undefined) continue;
    const asset = assets.get(id);
    if (!asset) continue;
    try {
      const data = await read(id);
      if (!data.ok || !data.value.size || data.value.size !== asset.size) continue;
      const url = await imageDataUrl(data.value.slice(0, data.value.size, asset.mediaType));
      if (!url) continue;
      const image = new Image();
      image.src = url;
      await image.decode();
      sources.set(id, url);
    } catch {
      // A failed asset read leaves the node in the exporter's fallback list.
    }
  }
  return sources;
}
