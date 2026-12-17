import { exportPng, exportSvg, pngSizeInfo, readSvgImages, type SvgExport } from "@blanco/export";
import { ROLES, sectionDisplayTitle } from "@blanco/model";
import type { Problem, Scene } from "@blanco/model";
import { ARCHITECTURE_EDGE_TYPE } from "@blanco/plugin-architecture/rules";
import { layoutSequence } from "@blanco/plugin-sequence";
import {
  Button,
  Dialog,
  DialogTitle,
  Switch,
  useEditor,
  useOnProblem,
  useSelection,
} from "@blanco/react";
import type { Session } from "@blanco/session";
import { color, shadow, size, type as typography } from "@blanco/theme";
import { AlertTriangle } from "lucide-react";
import { useEffect, useMemo, useRef, useState, type ReactNode, type RefObject } from "react";
import { canSaveSessionEditableFile, download, saveSessionEditableFile } from "./native-download";

function missingObjectLabel(
  scene: Scene,
  editor: ReturnType<typeof useEditor>,
  id: string,
  type: string,
): string {
  const node = scene.nodes.find((n) => n.id === id);
  const text = node
    ? [node.texts["title"], node.texts["label"], node.texts["body"], node.texts["alt"]]
        .find((value): value is string => typeof value === "string" && value.trim().length > 0)
        ?.trim()
    : undefined;
  const accessible = node ? editor.shape(type)?.accessibleName(node).trim() : undefined;
  const display = text ?? accessible;
  return display && display !== type ? `${display} (${type})` : type;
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

function clipboardAllowed(source: Session): boolean {
  const policy = source.exportPolicy?.clipboard;
  return (
    policy === undefined ||
    (policy !== "none" && ROLES.indexOf(source.role) <= ROLES.indexOf(policy))
  );
}
export function selectionPictures(
  source: Session,
  open: () => void,
):
  | {
      export: () => void;
      copy: ((editor: ReturnType<typeof useEditor>) => Promise<Problem | undefined>) | undefined;
    }
  | undefined {
  if (!canExportBoardPicture(source)) return undefined;
  return {
    export: open,
    copy: clipboardAllowed(source)
      ? async (editor: ReturnType<typeof useEditor>): Promise<Problem | undefined> => {
          const permitted = () => canExportBoardPicture(source) && clipboardAllowed(source);
          const denied: Problem = {
            code: "RULE_VIOLATION",
            message: "Export is turned off for this board.",
            requestId: "export",
            retryable: false,
          };
          if (!permitted()) return denied;
          const scene = pictureScene(source.snapshot().scene),
            ids = [...editor.view().selection];
          const imageSources = await readSvgImages(scene, (id) =>
            source.assets.read(id, "original"),
          );
          const svg = exportSvg({
            fallback: "placeholder",
            scene,
            scope: { kind: "selection", ids },
            shape: (type) => editor.shape(type),
            imageSources,
            ...(source.creatorName ? { creatorName: source.creatorName } : {}),
          });
          if (!svg.ok) return svg.problem;
          const png = await exportPng({ ...svg.value, scale: 1 });
          if (!png.ok) return png.problem;
          if (!permitted()) return denied;
          if (typeof ClipboardItem === "undefined" || typeof navigator.clipboard === "undefined")
            return {
              code: "UNAVAILABLE",
              message: "Image clipboard is unavailable.",
              requestId: "clipboard",
              retryable: false,
            };
          try {
            await navigator.clipboard.write([new ClipboardItem({ "image/png": png.value })]);
            return undefined;
          } catch (error) {
            return {
              code:
                error instanceof DOMException && error.name === "NotAllowedError"
                  ? "PERMISSION_DENIED"
                  : "UNAVAILABLE",
              requestId: "clipboard",
              retryable: true,
              message: "Could not copy the selection as PNG.",
            };
          }
        }
      : undefined,
  };
}
type Format = "PNG" | "SVG" | "Editable file (.blanco)";
type Scope = "Whole board" | "Section" | "Selection";

function Segments<T extends string>({
  label,
  accessibleLabel = label,
  options,
  value,
  change,
  disabled = [],
}: {
  readonly label: string;
  readonly accessibleLabel?: string;
  readonly options: readonly T[];
  readonly value: T;
  readonly change: (next: T) => void;
  readonly disabled?: readonly T[];
}): ReactNode {
  return (
    <div role="group" aria-label={accessibleLabel}>
      <span style={{ fontWeight: typography.bodyStrong.weight }}>{label}</span>
      <div style={{ display: "flex", flexWrap: "wrap", gap: size.space["1"] }}>
        {options.map((option) => (
          <Button
            key={option}
            variant="ghost"
            disabled={disabled.includes(option)}
            aria-pressed={option === value}
            style={{ minWidth: size["target.min"], minHeight: size["target.min"] }}
            onClick={() => {
              change(option);
            }}
          >
            {option}
          </Button>
        ))}
      </div>
    </div>
  );
}

export interface ExportPreferences {
  scale: string;
  transparent: boolean;
}

export function useExportPreferences(): RefObject<ExportPreferences> {
  return useRef({ scale: "2×", transparent: false });
}

export function ExportDialog({
  preferences,
  initialSelection = false,
  source,
  title,
  container,
  close,
  restoreFocus,
}: {
  readonly initialSelection?: boolean;
  readonly preferences: RefObject<ExportPreferences>;
  readonly source: Session;
  readonly title?: string | undefined;
  readonly container: RefObject<HTMLElement | null>;
  readonly close: () => void;
  readonly restoreFocus: () => void;
}): ReactNode {
  const editor = useEditor();
  const selected = useSelection();
  const onProblem = useOnProblem();
  const [snapshot, setSnapshot] = useState(() => source.snapshot().scene);
  useEffect(
    () =>
      source.subscribe(() => {
        setSnapshot(source.snapshot().scene);
      }),
    [source],
  );
  const scene = useMemo(
    () => pictureScene(title === undefined ? snapshot : { ...snapshot, title }),
    [snapshot, title],
  );
  const sections = scene.nodes.filter((n) => n.type === "core.section");
  const [sectionId, setSection] = useState("");
  const currentSection =
    sections.find((n) => n.id === sectionId) ??
    sections.find((n) => selected.includes(n.id)) ??
    sections[0];
  const [scope, setScope] = useState<Scope>(initialSelection ? "Selection" : "Whole board");
  const [format, setFormat] = useState<Format>("PNG");
  const native = format === "Editable file (.blanco)";
  const [grid, setGrid] = useState(false);
  const [transparent, setTransparent] = useState(preferences.current.transparent);
  const [scale, setScale] = useState(preferences.current.scale);
  const [showObjects, setShowObjects] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState("");
  const [previewProblem, setPreviewProblem] = useState<Problem>();
  const [prepared, setPrepared] = useState<{ image: SvgExport; omitted: SvgExport } | undefined>();
  const [previewUrl, setPreviewUrl] = useState("");
  const lock = useRef(false);
  const live = useRef(true);
  const noticeRef = useRef<HTMLParagraphElement>(null);
  useEffect(() => {
    if (notice && typeof noticeRef.current?.scrollIntoView === "function") {
      noticeRef.current.scrollIntoView({ block: "nearest" });
    }
  }, [notice]);
  useEffect(() => {
    live.current = true;
    return () => {
      live.current = false;
    };
  }, []);
  const gridMode: "lines" | "dots" = editor.view().grid?.mode === "lines" ? "lines" : "dots";
  const effectiveScope = native ? "Whole board" : scope;
  const frame = currentSection?.id;
  useEffect(() => {
    let active = true;
    let url: string | undefined;
    setPreviewProblem(undefined);
    setPrepared(undefined);
    setPreviewUrl("");
    setNotice("");
    if (!canExportBoardPicture(source)) return;
    void readSvgImages(scene, (id) => source.assets.read(id, "original"))
      .then((imageSources) => {
        if (!active || !canExportBoardPicture(source)) return;
        const request = {
          scene,
          shape: (type: string) => editor.shape(type),
          imageSources,
          scope:
            effectiveScope === "Selection"
              ? ({ kind: "selection", ids: selected } as const)
              : effectiveScope === "Section" && frame
                ? ({ kind: "section", id: frame } as const)
                : ({ kind: "board" } as const),
          ...(grid && !native ? ({ includeGrid: gridMode } as const) : {}),
          ...(source.creatorName ? { creatorName: source.creatorName } : {}),
        };
        const build = (fallback: "placeholder" | "omit") => {
          const result = exportSvg({ ...request, fallback });
          if (result.ok && !transparent && !native) {
            const doc = new DOMParser().parseFromString(result.value.svg, "image/svg+xml");
            const root = doc.documentElement;
            const bounds = (root.getAttribute("viewBox") ?? "").split(" ");
            const rect = doc.createElementNS(root.namespaceURI, "rect");
            ["x", "y", "width", "height"].forEach((key, i) => {
              rect.setAttribute(key, bounds[i] ?? "0");
            });
            rect.setAttribute("fill", color["surface.panel"]);
            root.prepend(rect);
            return {
              ...result,
              value: { ...result.value, svg: new XMLSerializer().serializeToString(root) },
            };
          }
          return result;
        };
        const result = build("placeholder");
        if (!result.ok) {
          if (!native) {
            setNotice(result.problem.message);
            setPreviewProblem(result.problem);
          }
          return;
        }
        const omitted = result.value.missing.length ? build("omit") : result;
        if (!omitted.ok) {
          setNotice(omitted.problem.message);
          setPreviewProblem(omitted.problem);
          return;
        }
        url = URL.createObjectURL(new Blob([result.value.svg], { type: "image/svg+xml" }));
        setPreviewUrl(url);
        setPrepared({ image: result.value, omitted: omitted.value });
      })
      .catch((error: unknown) => {
        if (active)
          setNotice(error instanceof Error ? error.message : "Could not prepare the preview.");
      });
    return () => {
      active = false;
      if (url) URL.revokeObjectURL(url);
    };
  }, [
    attempt,
    scene,
    source,
    editor,
    selected,
    frame,
    effectiveScope,
    grid,
    native,
    transparent,
    gridMode,
  ]);
  const mime = format === "SVG" ? "image/svg+xml" : "image/png";
  const canCopy =
    !native &&
    clipboardAllowed(source) &&
    "clipboard" in navigator &&
    typeof navigator.clipboard.write === "function" &&
    typeof ClipboardItem !== "undefined" &&
    (typeof ClipboardItem.supports !== "function" || ClipboardItem.supports(mime));
  const [fallbackAction, setFallbackAction] = useState<"copy" | "download">("download");
  const write = async (
    action: "copy" | "download",
    image = prepared?.image,
    allowMissing = false,
  ): Promise<void> => {
    if (lock.current) return;
    if (!native && image?.missing.length && !allowMissing) {
      setFallbackAction(action);
      setShowObjects(true);
      return;
    }
    lock.current = true;
    setBusy(true);
    try {
      if (native) {
        const saved = await saveSessionEditableFile(source, title);
        if (!saved.ok) {
          setNotice(saved.problem.message);
          onProblem?.(saved.problem);
          return;
        }
      } else {
        if (!canExportBoardPicture(source) || (action === "copy" && !clipboardAllowed(source))) {
          setNotice("Export is turned off for this board.");
          return;
        }
        if (!image) {
          if (previewProblem) onProblem?.(previewProblem);
          return;
        }
        let blob: Blob;
        if (format === "SVG") blob = new Blob([image.svg], { type: mime });
        else {
          const png = await exportPng({ ...image, scale: parseFloat(scale) });
          if (!png.ok) {
            onProblem?.(png.problem);
            setNotice(
              png.problem.message +
                (png.problem.code === "TOO_LARGE"
                  ? " Choose a lower scale or export a section."
                  : ""),
            );
            return;
          }
          blob = png.value;
        }
        if (!live.current) return;
        if (!canExportBoardPicture(source) || (action === "copy" && !clipboardAllowed(source))) {
          setNotice("Export is turned off for this board.");
          return;
        }
        if (action === "copy")
          await navigator.clipboard.write([new ClipboardItem({ [mime]: blob })]);
        else download(blob, (scene.title.trim() || "board") + "." + format.toLowerCase());
      }
      if (live.current) close();
    } catch (error) {
      setNotice(
        action === "copy"
          ? "Could not copy to the clipboard. Download the file instead."
          : error instanceof Error
            ? error.message
            : "The file operation failed.",
      );
    } finally {
      lock.current = false;
      if (live.current) setBusy(false);
    }
  };
  const missing = native ? [] : (prepared?.image.missing ?? []);
  const pngInfo =
    format === "PNG" && prepared
      ? pngSizeInfo(prepared.image.width, prepared.image.height, parseFloat(scale))
      : null;
  const pngRefused = pngInfo?.overRefuse ?? false;
  return (
    <Dialog
      container={container}
      open
      scrim
      onOpenChange={(open) => {
        if (!open) close();
      }}
      onCloseAutoFocus={(event) => {
        event.preventDefault();
        restoreFocus();
      }}
    >
      <section
        data-blanco-occupied="panel"
        style={{
          position: "absolute",
          zIndex: 15,
          insetInlineStart: "50%",
          insetBlockStart: "50%",
          translate: "-50% -50%",
          width: size["export.previewWidth"] * 2,
          maxWidth: "calc(100% - 2 * " + String(size["chrome.inset"]) + "px)",
          boxSizing: "border-box",
          maxHeight: "calc(100% - 2 * " + String(size["chrome.inset"]) + "px)",
          overflow: "hidden",
          padding: size.space["4"],
          borderRadius: size.radius.xl,
          boxShadow: shadow.overlay,
          background: color["surface.panel"],
          color: color["text.primary"],
          display: "grid",
          gridTemplateRows: "auto minmax(0, 1fr) auto",
          gap: size.space["2"],
        }}
      >
        <DialogTitle>
          <h2 style={{ fontSize: typography.title.size, margin: 0 }}>Export</h2>
        </DialogTitle>
        <div
          data-export-body=""
          style={{ overflowY: "auto", minHeight: 0, display: "grid", gap: size.space["2"] }}
        >
          <div
            style={{
              display: "flex",
              justifyContent: "center",
              background: color["surface.canvas"],
              borderRadius: size.radius.md,
            }}
          >
            {previewUrl ? (
              <img
                src={previewUrl}
                alt="Export preview"
                style={{
                  width: size["export.previewWidth"],
                  maxWidth: "100%",
                  height: size["export.previewHeight"],
                  objectFit: "contain",
                }}
              />
            ) : (
              <span
                style={{
                  height: size["export.previewHeight"],
                  display: "grid",
                  placeItems: "center",
                }}
              >
                No preview available
              </span>
            )}
          </div>
          <Segments<Scope>
            label="What"
            options={["Selection", "Section", "Whole board"]}
            value={effectiveScope}
            change={setScope}
            disabled={[
              ...(!selected.length || native ? ["Selection" as const] : []),
              ...(!sections.length || native ? ["Section" as const] : []),
            ]}
          />
          {effectiveScope === "Section" && sections.length > 1 && (
            <div role="group" aria-label="Choose section">
              {sections.map((n) => (
                <Button
                  key={n.id}
                  aria-pressed={n.id === frame}
                  style={{ minWidth: size["target.min"], minHeight: size["target.min"] }}
                  onClick={() => {
                    setSection(n.id);
                  }}
                >
                  {sectionDisplayTitle(n.texts["title"])}
                </Button>
              ))}
            </div>
          )}
          <Segments<Format>
            label="Format"
            accessibleLabel="Export format"
            options={
              canSaveSessionEditableFile(source)
                ? ["PNG", "SVG", "Editable file (.blanco)"]
                : ["PNG", "SVG"]
            }
            value={format}
            change={setFormat}
          />
          {format === "PNG" && (
            <>
              <Segments
                label="Scale"
                options={["0.5×", "1×", "2×"]}
                value={scale}
                change={(value) => {
                  preferences.current.scale = value;
                  setScale(value);
                }}
              />
              {pngInfo && (
                <div
                  style={{
                    display: "grid",
                    gap: size.space["1"],
                    fontSize: typography.caption.size,
                  }}
                >
                  <span style={{ color: color["text.secondary"] }}>
                    {pngInfo.width.toLocaleString("en-US")} ×{" "}
                    {pngInfo.height.toLocaleString("en-US")} px, about{" "}
                    {pngInfo.megaBytes.toLocaleString("en-US")} MB in memory
                  </span>
                  {pngInfo.overRefuse && pngInfo.refuseReason ? (
                    <p role="alert" style={{ margin: 0, color: color["text.danger"] }}>
                      {pngInfo.refuseReason} Choose a lower scale or export a section.
                    </p>
                  ) : pngInfo.overWarn ? (
                    <p
                      style={{
                        margin: 0,
                        display: "flex",
                        alignItems: "center",
                        gap: size.space["1"],
                        color: color["text.warning"],
                      }}
                    >
                      <AlertTriangle
                        size={size["icon.size"]}
                        strokeWidth={size["icon.stroke"]}
                        color={color["status.warning"]}
                        aria-hidden
                      />
                      <span>
                        Large PNGs may fail on iPhone and iPad. Choose a lower scale or export a
                        section.
                      </span>
                    </p>
                  ) : null}
                </div>
              )}
            </>
          )}
          {!native && (
            <div style={{ display: "flex", flexWrap: "wrap", columnGap: size.space["4"] }}>
              <Switch
                label="Transparent background"
                checked={transparent}
                onCheckedChange={(value) => {
                  preferences.current.transparent = value;
                  setTransparent(value);
                }}
              />
              <Switch label="Include grid" checked={grid} onCheckedChange={setGrid} />
            </div>
          )}
          {missing.length > 0 && (
            <aside
              style={{
                padding: size.space["2"],
                background: color["surface.warningSubtle"],
                borderRadius: size.radius.md,
              }}
            >
              Some objects cannot be exported as drawn.{" "}
              <Button
                variant="ghost"
                aria-expanded={showObjects}
                onClick={() => {
                  setShowObjects(!showObjects);
                }}
              >
                Show objects
              </Button>
              {showObjects && (
                <div role="group" aria-label="Export fallback">
                  <ul>
                    {missing.map((m) => (
                      <li key={m.id}>
                        {missingObjectLabel(scene, editor, m.id, m.type)} ·{" "}
                        {m.reason === "asset" ? "Asset unavailable" : "No vector exporter"}
                      </li>
                    ))}
                  </ul>
                  <Button
                    onClick={() => {
                      setAttempt((n) => n + 1);
                    }}
                  >
                    Retry
                  </Button>
                  <Button
                    disabled={busy || pngRefused}
                    onClick={() => void write(fallbackAction, prepared?.image, true)}
                  >
                    Export with placeholders
                  </Button>
                  <Button
                    disabled={busy || pngRefused}
                    onClick={() => void write(fallbackAction, prepared?.omitted, true)}
                  >
                    Omit unavailable objects
                  </Button>
                  <Button
                    variant="ghost"
                    onClick={() => {
                      setShowObjects(false);
                    }}
                  >
                    Cancel
                  </Button>
                </div>
              )}
            </aside>
          )}
          {notice && (
            <p ref={noticeRef} role="alert" style={{ margin: 0, color: color["text.danger"] }}>
              {notice}
            </p>
          )}
          {!native && !canCopy && (
            <span>
              {clipboardAllowed(source)
                ? "Clipboard unavailable. Download the file instead."
                : "Copy is turned off for this board."}
            </span>
          )}
        </div>
        <div
          style={{ display: "flex", flexWrap: "wrap", gap: size.space["2"], justifyContent: "end" }}
        >
          <Button variant="secondary" onClick={close}>
            Close
          </Button>
          {canCopy && (
            <Button
              disabled={busy || (!prepared && !previewProblem) || pngRefused}
              onClick={() => void write("copy")}
            >
              Copy
            </Button>
          )}
          <Button
            variant="primary"
            disabled={busy || (!native && !prepared && !previewProblem) || pngRefused}
            onClick={() => void write("download")}
          >
            Download
          </Button>
        </div>
      </section>
    </Dialog>
  );
}
