import { ASSET_MEDIA_TYPES, LIMITS, sha256Hex, sha256Utf8 } from "@blanco/model";
import type { Id, Problem, Result } from "@blanco/model";
import type { AssetTransport, SharedAssetPort } from "./phase2-contracts";
import { err, failure, ok } from "./values";

type AssetResult = Result<{ readonly assetId: Id }>;

interface Upload {
  file?: Blob;
  state: "pending" | "failed" | "ready";
  problem?: Problem;
  running?: Promise<AssetResult>;
}

export class SharedAssets implements SharedAssetPort {
  readonly #abort = new AbortController();
  readonly #uploads = new Map<Id, Upload>();
  readonly #reservations = new Map<Id, Promise<AssetResult>>();
  readonly #readProblems = { preview: new Map<Id, Problem>(), original: new Map<Id, Problem>() };
  #staging = 0;

  constructor(
    private readonly boardId: Id,
    private readonly transport: AssetTransport | undefined,
    private readonly enabled: () => boolean,
    private readonly canWrite: () => boolean,
    private readonly attached: (assetId: Id) => boolean,
    private readonly changed: (assetId?: Id) => void,
  ) {}

  get pending(): number {
    return (
      this.#staging + [...this.#uploads.values()].filter(({ state }) => state !== "ready").length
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

  async stage(file: Blob, name: string): Promise<AssetResult> {
    if (!this.available()) return this.unavailable();
    if (!this.canWrite()) return this.forbidden();
    if (file.size > LIMITS.assetBytes)
      return err(failure("TOO_LARGE", this.boardId, "The asset is too large"));
    if (file.size === 0 || !ASSET_MEDIA_TYPES.some((type) => type === file.type))
      return err(failure("VALIDATION", this.boardId, "Choose a nonempty PNG, JPEG, or WebP image"));

    this.#staging += 1;
    this.changed();
    try {
      const sha256 = sha256Hex(new Uint8Array(await file.arrayBuffer()));
      if (!this.available()) return this.unavailable();
      if (!this.canWrite()) return this.forbidden();
      const assetId = `asset-${sha256Utf8(JSON.stringify([sha256, file.type, name]))}`;
      if (this.#uploads.has(assetId)) return ok({ assetId });
      const existing = this.#reservations.get(assetId);
      if (existing) return await existing;
      const reserve = this.reserve(assetId, sha256, file, name);
      this.#reservations.set(assetId, reserve);
      try {
        return await reserve;
      } finally {
        this.#reservations.delete(assetId);
      }
    } catch {
      return err(failure("UNAVAILABLE", this.boardId, "Could not stage the image"));
    } finally {
      this.#staging -= 1;
      this.changed();
    }
  }

  private async reserve(
    assetId: Id,
    sha256: string,
    file: Blob,
    name: string,
  ): Promise<AssetResult> {
    if (!this.transport) return this.unavailable();
    const reserved = await this.transport.reserve(
      this.boardId,
      { assetId, sha256, mediaType: file.type, bytes: file.size, name },
      assetId,
      this.#abort.signal,
    );
    if (!this.available()) return this.unavailable();
    if (!reserved.ok) return reserved;
    if (reserved.value.assetId !== assetId)
      return err(failure("VALIDATION", assetId, "The reservation returned a different asset ID"));
    if (reserved.value.status === "ready") {
      this.#uploads.set(assetId, { state: "ready" });
      this.changed(assetId);
    } else {
      const entry: Upload = { state: "pending", file };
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
    return entry.running ?? this.upload(assetId, entry);
  }

  private upload(assetId: Id, entry: Upload): Promise<AssetResult> {
    const { file } = entry;
    if (!file || !this.transport) return Promise.resolve(this.unavailable());
    entry.state = "pending";
    delete entry.problem;
    const put = this.transport.put.bind(this.transport);
    const run = async (): Promise<AssetResult> => {
      let result: Result<void>;
      try {
        result = await put(this.boardId, assetId, file, this.#abort.signal);
      } catch {
        result = err(failure("UNAVAILABLE", assetId, "Could not upload the image"));
      }
      delete entry.running;
      if (this.#abort.signal.aborted) return this.unavailable();
      if (result.ok) {
        entry.state = "ready";
        delete entry.file;
      } else {
        entry.state = "failed";
        entry.problem = result.problem;
      }
      this.changed(assetId);
      return result.ok ? ok({ assetId }) : result;
    };
    // Install the shared promise before starting the request or notifying listeners.
    entry.running = Promise.resolve().then(run);
    this.changed(assetId);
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
      this.changed(assetId);
    } else if (problems.delete(assetId)) {
      this.changed(assetId);
    }
    return result;
  }

  close(): void {
    this.#abort.abort();
    this.#uploads.clear();
    this.#reservations.clear();
    this.#readProblems.preview.clear();
    this.#readProblems.original.clear();
  }
}
