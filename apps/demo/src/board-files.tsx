import { exportPng, exportSvg, readSvgImages, type SvgExport } from "@blanco/export";
import { ROLES } from "@blanco/model";
import type { Result, Scene } from "@blanco/model";
import { ARCHITECTURE_EDGE_TYPE } from "@blanco/plugin-architecture/rules";
import { layoutSequence } from "@blanco/plugin-sequence";
import { useEditor } from "@blanco/react";
import type { Session } from "@blanco/session";
import { color, size } from "@blanco/theme";
import { useRef, useState, type ReactNode } from "react";
import { canSaveSessionEditableFile, download, saveSessionEditableFile } from "./native-download";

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

export function canExportBoardPicture(source: Session): boolean {
  const minimum = source.exportPolicy?.image;
  return (
    source.capabilities.includes("export") &&
    source.status().kind !== "closed" &&
    minimum !== "none" &&
    (minimum === undefined || ROLES.indexOf(source.role) <= ROLES.indexOf(minimum))
  );
}

/** [draft] Whole-board downloads with an explicit choice when objects need fallback. */
export function BoardFiles({
  importFile,
  source,
  title,
  desktop,
}: {
  readonly importFile?: (file: File) => Promise<Result<void>>;
  readonly source: Session;
  readonly title?: string;
  readonly desktop?: {
    readonly action: "picture" | "import";
    readonly close: () => void;
  };
}): ReactNode {
  const editor = useEditor();
  const [menu, setMenu] = useState(false);
  const [includeGrid, setIncludeGrid] = useState(false);
  const pictureOpen = desktop ? desktop.action === "picture" : menu;
  const close = () => {
    setIncludeGrid(false);
    if (desktop) desktop.close();
    else setMenu(false);
  };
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
    if (!canExportBoardPicture(source)) {
      setNotice("Export policy denies this picture");
      return;
    }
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
      if (!canExportBoardPicture(source)) {
        setNotice("Export policy denies this picture");
        return;
      }
      download(result.value, `${filename}.png`);
    }
    setPending(null);
    close();
  };
  const picture = async (format: Picture): Promise<void> => {
    setPending(null);
    if (!canExportBoardPicture(source)) {
      setNotice("Export policy denies this picture");
      return;
    }
    const snapshot = source.snapshot().scene;
    const scene = pictureScene(title === undefined ? snapshot : { ...snapshot, title });
    const filename = scene.title.trim() || "board";
    const imageSources = await readSvgImages(scene, (id) => source.assets.read(id, "original"));
    const grid = editor.view().grid?.mode === "lines" ? "lines" : "dots";
    const request = {
      scene,
      shape: (type: string) => editor.shape(type),
      scope: { kind: "board" },
      imageSources,
      ...(source.creatorName ? { creatorName: source.creatorName } : {}),
      ...(includeGrid ? ({ includeGrid: grid } as const) : {}),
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
    const result = await saveSessionEditableFile(source, title);
    if (!result.ok) {
      setNotice(result.problem.message);
      return;
    }
    close();
  };

  return (
    <section
      aria-label="Board files"
      style={
        desktop
          ? undefined
          : {
              position: "absolute",
              zIndex: 2,
              top: size["header.height"] + size.space["2"],
              insetInlineEnd: size.space["3"],
              background: color["surface.panel"],
              borderRadius: size.radius.md,
              padding: size.space["2"],
            }
      }
    >
      {!desktop && (
        <>
          <button
            type="button"
            aria-expanded={menu}
            onClick={() => {
              setMenu(!menu);
              setIncludeGrid(false);
              setPending(null);
            }}
            disabled={busy}
          >
            Export
          </button>{" "}
        </>
      )}
      {importFile && (!desktop || desktop.action === "import") && (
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
      )}
      {pictureOpen && (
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
          {canSaveSessionEditableFile(source) && (
            <button
              type="button"
              disabled={busy}
              onClick={() => {
                work(native);
              }}
            >
              Editable file (.blanco)
            </button>
          )}{" "}
          <label>
            <input
              type="checkbox"
              checked={includeGrid}
              disabled={busy}
              onChange={(event) => {
                setIncludeGrid(event.currentTarget.checked);
              }}
            />
            Include grid
          </label>{" "}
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
      {desktop && (
        <button type="button" onClick={close}>
          Close board files
        </button>
      )}
      {notice && (
        <p role="alert" style={{ color: color["text.danger"] }}>
          {notice}
        </p>
      )}
    </section>
  );
}
