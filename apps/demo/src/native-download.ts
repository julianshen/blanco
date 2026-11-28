import { writeNativeFile } from "@blanco/export";
import type { Result, Scene, Sha256 } from "@blanco/model";

export function download(blob: Blob, filename: string): void {
  const link = document.createElement("a");
  const url = URL.createObjectURL(blob);
  link.href = url;
  link.download = filename;
  document.body.append(link);
  try {
    link.click();
  } finally {
    link.remove();
    setTimeout(() => {
      URL.revokeObjectURL(url);
    }, 1000);
  }
}

export function saveEditableFile(
  scene: Scene,
  assets: ReadonlyMap<Sha256, Uint8Array>,
): Result<void> {
  const file = writeNativeFile(scene, assets);
  if (!file.ok) return file;
  download(
    new Blob([new Uint8Array(file.value)], { type: "application/zip" }),
    `${scene.title.trim() || "board"}.blanco`,
  );
  return { ok: true, value: undefined };
}
