import { writeNativeFile } from "@blanco/export";
import { ROLES } from "@blanco/model";
import type { Problem, Result, Scene, Sha256 } from "@blanco/model";
import type { Session } from "@blanco/session";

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

export function canSaveSessionEditableFile(source: Session): boolean {
  const minimum = source.exportPolicy?.native;
  return (
    minimum === undefined ||
    (minimum !== "none" &&
      source.status().kind !== "closed" &&
      ROLES.indexOf(source.role) <= ROLES.indexOf(minimum))
  );
}

export async function saveSessionEditableFile(
  source: Session,
  title?: string,
): Promise<Result<void>> {
  const denied = {
    code: "PERMISSION_DENIED",
    message: "Export policy denies this editable file",
    requestId: source.boardId,
    retryable: false,
  } as const;
  if (!canSaveSessionEditableFile(source)) return { ok: false, problem: denied };
  const scene = source.snapshot().scene;
  const bytes = new Map<Sha256, Uint8Array>();
  const errors = new Map<Sha256, Problem>();
  for (const asset of scene.assets) {
    if (bytes.has(asset.sha256)) continue;
    const read = await source.assets.read(asset.id, "original");
    if (read.ok) {
      bytes.set(asset.sha256, new Uint8Array(await read.value.arrayBuffer()));
      errors.delete(asset.sha256);
    } else errors.set(asset.sha256, read.problem);
  }
  if (!canSaveSessionEditableFile(source)) return { ok: false, problem: denied };
  const failure = errors.values().next();
  if (!failure.done) return { ok: false, problem: failure.value };
  return saveEditableFile(title === undefined ? scene : { ...scene, title }, bytes);
}
