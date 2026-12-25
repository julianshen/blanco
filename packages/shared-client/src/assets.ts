import { ASSET_MEDIA_TYPES, LIMITS, sha256Hex, sha256Utf8 } from "@blanco/model";
import type { Id, Problem, Result } from "@blanco/model";
import type { AssetTransport, SharedAssetPort } from "./phase2-contracts";
import { err, failure, Listeners, ok } from "./values";

type AssetResult = Result<{ readonly assetId: Id }>;

interface Upload {
  file?: Blob;
  preview?: Blob;
  originalStored?: boolean;
  previewStored?: boolean;
  state: "pending" | "failed" | "ready";
  problem?: Problem;
  running?: Promise<AssetResult>;
}

const PREVIEW_PROBLEM = "Could not prepare a preview of the image.";

export class SharedAssets implements SharedAssetPort {
  readonly #abort = new AbortController();
  readonly #uploads = new Map<Id, Upload>();
  readonly #owners = new Map<Id, number>();
  readonly #reservations = new Map<Id, Promise<AssetResult>>();
  readonly #readProblems = { preview: new Map<Id, Problem>(), original: new Map<Id, Problem>() };
  #staging = 0;

  constructor(
    private readonly boardId: Id,
    private readonly transport: AssetTransport | undefined,
    private readonly makePreview: ((file: Blob) => Promise<Blob>) | undefined,
    private readonly enabled: () => boolean,
    private readonly canWrite: () => boolean,
    private readonly attached: (assetId: Id) => boolean,
    private readonly inOutbox: (assetId: Id) => boolean,
    private readonly changed: (assetId?: Id) => void,
  ) {}

  readonly #progress = new Listeners<void>();

  private notify(assetId?: Id): void {
    this.changed(assetId);
    this.#progress.emit();
  }

  waitForUploads(signal: AbortSignal): Promise<Result<void>> {
    return new Promise((resolve) => {
      const check = (): void => {
        const failed = [...this.#uploads.values()].some(
          (entry) => entry.state === "failed" && entry.problem?.retryable,
        );
        if (!failed && !signal.aborted && !this.#abort.signal.aborted && this.pending) return;
        stop();
        signal.removeEventListener("abort", check);
        resolve(
          failed || signal.aborted || this.#abort.signal.aborted
            ? err(
                failure(
                  "UNAVAILABLE",
                  this.boardId,
                  "Image upload incomplete. Keep this tab open and retry the upload.",
                ),
              )
            : ok(undefined),
        );
      };
      const stop = this.#progress.add(check);
      signal.addEventListener("abort", check, { once: true });
      check();
    });
  }

  get pending(): number {
    return (
      this.#staging +
      [...this.#uploads.values()].filter(
        ({ state, problem }) => state === "pending" || (state === "failed" && problem?.retryable),
      ).length
    );
  }

  private available(): boolean {
    return Boolean(this.transport && !this.#abort.signal.aborted && this.enabled());
  }

  private unavailable(): Result<never> {
    return err(failure("UNAVAILABLE", this.boardId, "Shared assets are unavailable"));
  }

  private forbidden(): Result<never> {
    return err(failure("PERMISSION_DENIED", this.boardId, "Role cannot upload assets"));
  }

  private async preparePreview(file: Blob): Promise<Result<Blob | undefined>> {
    if (!this.makePreview) return ok(undefined);
    try {
      const preview = await this.makePreview(file);
      if (
        !(preview instanceof Blob) ||
        preview.size === 0 ||
        preview.size > LIMITS.assetBytes ||
        !ASSET_MEDIA_TYPES.some((type) => type === preview.type)
      )
        return err(failure("VALIDATION", this.boardId, PREVIEW_PROBLEM));
      return ok(preview);
    } catch {
      return err(failure("VALIDATION", this.boardId, PREVIEW_PROBLEM));
    }
  }

  async stage(file: Blob, name: string): Promise<AssetResult> {
    if (!this.available()) return this.unavailable();
    if (!this.canWrite()) return this.forbidden();
    if (file.size > LIMITS.assetBytes)
      return err(failure("TOO_LARGE", this.boardId, "The asset is too large"));
    if (file.size === 0 || !ASSET_MEDIA_TYPES.some((type) => type === file.type))
      return err(failure("VALIDATION", this.boardId, "Choose a nonempty PNG, JPEG, or WebP image"));

    this.#staging += 1;
    this.notify();
    try {
      const sha256 = sha256Hex(new Uint8Array(await file.arrayBuffer()));
      if (!this.available()) return this.unavailable();
      if (!this.canWrite()) return this.forbidden();
      const assetId = `asset-${sha256Utf8(JSON.stringify([sha256, file.type, name]))}`;
      this.#owners.set(assetId, (this.#owners.get(assetId) ?? 0) + 1);
      let acquired = false;
      try {
        const staged = await this.stageKnown(assetId, sha256, file, name);
        acquired = staged.ok;
        return staged;
      } finally {
        if (!acquired) this.discardStaged(assetId);
      }
    } catch {
      return err(failure("UNAVAILABLE", this.boardId, "Could not stage the image"));
    } finally {
      this.#staging -= 1;
      this.notify();
    }
  }

  private async stageKnown(
    assetId: Id,
    sha256: string,
    file: Blob,
    name: string,
  ): Promise<AssetResult> {
    const prior = this.#uploads.get(assetId);
    if (prior?.state === "failed" && prior.problem?.retryable) return await this.retry(assetId);
    if (prior && prior.state !== "failed") return ok({ assetId });
    const existing = this.#reservations.get(assetId);
    if (existing) return await existing;
    const reserve = this.reserve(assetId, sha256, file, name);
    this.#reservations.set(assetId, reserve);
    try {
      return await reserve;
    } finally {
      this.#reservations.delete(assetId);
    }
  }

  discardStaged(assetId: Id): void {
    const owners = this.#owners.get(assetId);
    if (!owners) return;
    if (owners > 1) {
      this.#owners.set(assetId, owners - 1);
      return;
    }
    this.#owners.delete(assetId);
    if (this.attached(assetId) || this.inOutbox(assetId)) return;
    if (this.#uploads.delete(assetId)) this.notify(assetId);
  }

  private async reserve(
    assetId: Id,
    sha256: string,
    file: Blob,
    name: string,
  ): Promise<AssetResult> {
    if (!this.transport) return this.unavailable();
    const prepared = await this.preparePreview(file);
    if (!prepared.ok) return prepared;
    const preview = prepared.value;
    const previewSha256 = preview
      ? sha256Hex(new Uint8Array(await preview.arrayBuffer()))
      : undefined;
    const reserved = await this.transport.reserve(
      this.boardId,
      {
        assetId,
        sha256,
        mediaType: file.type,
        bytes: file.size,
        name,
        ...(preview && previewSha256
          ? {
              preview: {
                sha256: previewSha256,
                mediaType: preview.type,
                bytes: preview.size,
              },
            }
          : {}),
      },
      assetId,
      this.#abort.signal,
    );
    if (!this.available()) return this.unavailable();
    if (!reserved.ok) return reserved;
    if (reserved.value.assetId !== assetId)
      return err(failure("VALIDATION", assetId, "The reservation returned a different asset ID"));
    if (reserved.value.status === "ready") {
      this.#uploads.set(assetId, { state: "ready" });
      this.notify(assetId);
    } else {
      const entry: Upload = { state: "pending", file, ...(preview ? { preview } : {}) };
      this.#uploads.set(assetId, entry);
      void this.upload(assetId, entry);
    }
    return ok({ assetId });
  }

  status(assetId: Id): ReturnType<SharedAssetPort["status"]> {
    if (!this.available()) return "unavailable";
    return this.#uploads.get(assetId)?.state ?? (this.attached(assetId) ? "ready" : "unavailable");
  }

  problem(assetId: Id): Problem | undefined {
    return this.available() ? this.#uploads.get(assetId)?.problem : undefined;
  }

  readProblem(assetId: Id, variant: "preview" | "original"): Problem | undefined {
    return this.available() ? this.#readProblems[variant].get(assetId) : undefined;
  }

  async retry(assetId: Id): Promise<AssetResult> {
    if (!this.available()) return this.unavailable();
    if (!this.canWrite()) return this.forbidden();
    if (this.status(assetId) === "ready") return ok({ assetId });
    const entry = this.#uploads.get(assetId);
    if (!entry) return err(failure("NOT_FOUND", assetId, "No pending upload for this image"));
    if (entry.problem && !entry.problem.retryable) return err(entry.problem);
    return entry.running ?? this.upload(assetId, entry);
  }

  private upload(assetId: Id, entry: Upload): Promise<AssetResult> {
    const { file, preview } = entry;
    if (!file || !this.transport) return Promise.resolve(this.unavailable());
    entry.state = "pending";
    delete entry.problem;
    const put = this.transport.put.bind(this.transport);
    const run = async (): Promise<AssetResult> => {
      let result: Result<void> = ok(undefined);
      try {
        if (!entry.originalStored) {
          result = await put(this.boardId, assetId, file, this.#abort.signal);
          if (this.#uploads.get(assetId) !== entry) return this.unavailable();
          if (result.ok) entry.originalStored = true;
        }
        if (result.ok && preview && !entry.previewStored) {
          result = await put(this.boardId, assetId, preview, this.#abort.signal, "preview");
          if (result.ok) entry.previewStored = true;
        }
      } catch {
        result = err(failure("UNAVAILABLE", assetId, "Could not upload the image"));
      }
      delete entry.running;
      if (this.#abort.signal.aborted || this.#uploads.get(assetId) !== entry)
        return this.unavailable();
      if (result.ok) {
        entry.state = "ready";
        delete entry.file;
        delete entry.preview;
      } else {
        entry.state = "failed";
        entry.problem = result.problem;
        if (!result.problem.retryable) {
          delete entry.file;
          delete entry.preview;
        }
      }
      this.notify(assetId);
      return result.ok ? ok({ assetId }) : result;
    };
    // Install the shared promise before starting the request or notifying listeners.
    entry.running = Promise.resolve().then(run);
    this.notify(assetId);
    return entry.running;
  }

  async read(assetId: Id, variant: "preview" | "original"): Promise<Result<Blob>> {
    if (!this.available() || !this.transport) return this.unavailable();
    let result: Result<Blob>;
    try {
      result = await this.transport.read(this.boardId, assetId, variant, this.#abort.signal);
    } catch {
      result = err(failure("UNAVAILABLE", assetId, "Could not read the image"));
    }
    if (!this.available()) return this.unavailable();
    const problems = this.#readProblems[variant];
    if (!result.ok && result.problem.code === "PERMISSION_DENIED") {
      problems.set(assetId, result.problem);
      this.notify(assetId);
    } else if (problems.delete(assetId)) {
      this.notify(assetId);
    }
    return result;
  }

  close(): void {
    this.#abort.abort();
    this.#progress.emit();
    this.#uploads.clear();
    this.#owners.clear();
    this.#reservations.clear();
    this.#readProblems.preview.clear();
    this.#readProblems.original.clear();
  }
}
