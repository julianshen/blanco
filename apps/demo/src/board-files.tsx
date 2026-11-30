import { exportPng, exportSvg, readSvgImages, type SvgExport } from "@blanco/export";
import type { Result, Scene, Sha256 } from "@blanco/model";
import { ARCHITECTURE_EDGE_TYPE } from "@blanco/plugin-architecture/rules";
import { layoutSequence } from "@blanco/plugin-sequence";
import { useEditor } from "@blanco/react";
import type { Session } from "@blanco/session";
import { color, size } from "@blanco/theme";
import { useRef, useState, type ReactNode } from "react";
import { download, saveEditableFile } from "./native-download";

type Picture = "PNG" | "SVG";
interface PendingExport {
  readonly format: Picture;
  readonly image: SvgExport;
  readonly omitted: SvgExport;
  readonly filename: string;
}

function pictureScene(scene: Scene): Scene {
  const layout = scene.nodes.some(({ type }) => type.startsWith("blanco.sequence."))
    ? layoutSequence(scene)
    : scene;
  if (!layout.edges.some(({ type }) => type === ARCHITECTURE_EDGE_TYPE)) return layout;
  return {
    ...layout,
    edges: layout.edges.map((edge) => {
      if (edge.type !== ARCHITECTURE_EDGE_TYPE) return edge;
      const label = [edge.props["event"], edge.props["protocol"], edge.props["description"]].find(
        (value): value is string => typeof value === "string" && value !== "",
      );
      return {
        ...edge,
        texts: { ...edge.texts, label: label ?? edge.texts["label"] ?? "" },
        props: { ...edge.props, endArrow: "arrow" },
      };
    }),
  };
}

/** [draft] Whole-board downloads with an explicit choice when objects need fallback. */
export function BoardFiles({
  importFile,
  source,
}: {
  readonly importFile: (file: File) => Promise<Result<void>>;
  readonly source: Session;
}): ReactNode {
  const editor = useEditor();
  const [menu, setMenu] = useState(false);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState("");
  const [scale, setScale] = useState(2);
  const [pending, setPending] = useState<PendingExport | null>(null);
  const running = useRef(false);
  const work = (operation: () => Promise<void>): void => {
    if (running.current) return;
    running.current = true;
    setBusy(true);
    setNotice("");
    void operation()
      .catch((error: unknown) => {
        setNotice(error instanceof Error ? error.message : "The file operation failed");
      })
      .finally(() => {
        running.current = false;
        setBusy(false);
      });
  };

  const writePicture = async (
    format: Picture,
    image: SvgExport,
    filename: string,
  ): Promise<void> => {
    if (format === "SVG") {
      download(new Blob([image.svg], { type: "image/svg+xml" }), `${filename}.svg`);
    } else {
      const result = await exportPng({
        svg: image.svg,
        width: image.width,
        height: image.height,
        scale,
      });
      if (!result.ok) {
        setNotice(result.problem.message);
        return;
      }
      download(result.value, `${filename}.png`);
    }
    setPending(null);
    setMenu(false);
  };
  const picture = async (format: Picture): Promise<void> => {
    setPending(null);
    const scene = pictureScene(source.snapshot().scene);
    const filename = scene.title.trim() || "board";
    const imageSources = await readSvgImages(scene, (id) => source.assets.read(id, "original"));
    const request = {
      scene,
      shape: (type: string) => editor.shape(type),
      scope: { kind: "board" },
      imageSources,
    } as const;
    const result = exportSvg({ ...request, fallback: "placeholder" });
    if (!result.ok) {
      setNotice(result.problem.message);
      return;
    }
    if (result.value.missing.length) {
      const omitted = exportSvg({ ...request, fallback: "omit" });
      if (!omitted.ok) {
        setNotice(omitted.problem.message);
        return;
      }
      setPending({ format, image: result.value, omitted: omitted.value, filename });
    } else await writePicture(format, result.value, filename);
  };
  const native = async (): Promise<void> => {
    const scene = source.snapshot().scene;
    const bytes = new Map<Sha256, Uint8Array>();
    const errors = new Map<Sha256, string>();
    for (const asset of scene.assets) {
      if (bytes.has(asset.sha256)) continue;
      const read = await source.assets.read(asset.id, "original");
      if (read.ok) {
        bytes.set(asset.sha256, new Uint8Array(await read.value.arrayBuffer()));
        errors.delete(asset.sha256);
      } else errors.set(asset.sha256, read.problem.message);
    }
    const failure = errors.values().next();
    if (!failure.done) {
      setNotice(failure.value);
      return;
    }
    const result = saveEditableFile(scene, bytes);
    if (!result.ok) {
      setNotice(result.problem.message);
      return;
    }
    setMenu(false);
  };

  return (
    <section
      aria-label="Board files"
      data-blanco-header-tools=""
      style={{
        position: "absolute",
        zIndex: 2,
        top: size["header.height"] + size.space["2"],
        insetInlineEnd: size.space["3"],
        background: color["surface.panel"],
        borderRadius: size.radius.md,
        padding: size.space["2"],
      }}
    >
      <button
        type="button"
        aria-expanded={menu}
        onClick={() => {
          setMenu(!menu);
          setPending(null);
        }}
        disabled={busy}
      >
        Export
      </button>{" "}
      <label>
        Import .blanco{" "}
        <input
          type="file"
          accept=".blanco"
          aria-label="Import .blanco"
          disabled={busy}
          onChange={(event) => {
            const file = event.currentTarget.files?.[0];
            event.currentTarget.value = "";
            if (file)
              work(async () => {
                const result = await importFile(file);
                if (!result.ok) setNotice(result.problem.message);
              });
          }}
        />
      </label>
      {menu && (
        <div role="group" aria-label="Export format">
          <button
            type="button"
            disabled={busy}
            onClick={() => {
              work(() => picture("PNG"));
            }}
          >
            PNG
          </button>{" "}
          <button
            type="button"
            disabled={busy}
            onClick={() => {
              work(() => picture("SVG"));
            }}
          >
            SVG
          </button>{" "}
          <button
            type="button"
            disabled={busy}
            onClick={() => {
              work(native);
            }}
          >
            Editable file (.blanco)
          </button>{" "}
          <label>
            PNG scale{" "}
            <select
              value={scale}
              disabled={busy}
              onChange={(event) => {
                setScale(Number(event.currentTarget.value));
              }}
            >
              <option value={2}>2×</option>
              <option value={1}>1×</option>
              <option value={0.5}>0.5×</option>
            </select>
          </label>
        </div>
      )}
      {pending && (
        <div role="group" aria-label="Export fallback">
          <p>Some objects cannot be exported as drawn.</p>
          <ul>
            {pending.image.missing.map(({ id, type, reason }) => (
              <li key={id}>
                {type} ({id}) · {reason === "asset" ? "Asset unavailable" : "No vector exporter"}
              </li>
            ))}
          </ul>
          <button
            type="button"
            disabled={busy}
            onClick={() => {
              work(() => picture(pending.format));
            }}
          >
            Retry
          </button>{" "}
          <button
            type="button"
            disabled={busy}
            onClick={() => {
              work(() => writePicture(pending.format, pending.image, pending.filename));
            }}
          >
            Export with placeholders
          </button>{" "}
          <button
            type="button"
            disabled={busy}
            onClick={() => {
              work(() => writePicture(pending.format, pending.omitted, pending.filename));
            }}
          >
            Omit unavailable objects
          </button>{" "}
          <button
            type="button"
            disabled={busy}
            onClick={() => {
              setPending(null);
            }}
          >
            Cancel
          </button>
        </div>
      )}
      {notice && (
        <p role="alert" style={{ color: color["text.danger"] }}>
          {notice}
        </p>
      )}
    </section>
  );
}
