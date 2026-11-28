import type {
  DiagMode,
  DiagramDiagnostic,
  DiagramImage,
  DiagramKind,
  DiagramSettings,
  EditorTheme,
} from "../domain/model";
import type {
  DiagramRenderer,
  ExportSink,
  PngRasterizer,
} from "../domain/ports";

export interface DiagramState {
  kind: DiagramKind;
  filePath: string | null;
  text: string;
  /** Bumped when a different file is loaded (resets editor history + view fit). */
  epoch: number;
  dirty: boolean;
  saving: boolean;
  rendering: boolean;
  image: DiagramImage | null;
  diagnostics: DiagramDiagnostic[];
  renderError: string | null;
  ui: { editorOpen: boolean; diagMode: DiagMode };
}

export interface EditorBridge {
  reveal(line: number, column: number): void;
}

export interface ControllerOptions {
  renderers: Record<DiagramKind, DiagramRenderer>;
  exportSink: ExportSink;
  rasterizer: PngRasterizer;
  getSettings(): DiagramSettings;
  getTheme(): EditorTheme;
  /** Called after every user edit; the view schedules auto-save. */
  onDirty(): void;
}

export type ExportResult =
  { ok: true; path: string } | { ok: false; error: string };

function errorMessage(e: unknown): string {
  return e instanceof Error ? e.message : String(e);
}

export class DiagramController {
  private state: DiagramState = {
    kind: "dbml",
    filePath: null,
    text: "",
    epoch: 0,
    dirty: false,
    saving: false,
    rendering: false,
    image: null,
    diagnostics: [],
    renderError: null,
    ui: { editorOpen: false, diagMode: "normal" },
  };

  private listeners = new Set<() => void>();
  private lastSaved = "";
  private renderSeq = 0;
  private renderTimer: number | null = null;
  private bridge: EditorBridge | null = null;

  constructor(private opts: ControllerOptions) {}

  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  };

  getState = (): DiagramState => this.state;

  private emit(patch: Partial<DiagramState>): void {
    this.state = { ...this.state, ...patch };
    for (const listener of this.listeners) listener();
  }

  // ------------------------------------------------------------ file lifecycle

  loadFile(
    filePath: string | null,
    kind: DiagramKind,
    text: string,
    clear: boolean,
  ): void {
    this.renderSeq++;
    this.cancelRenderTimer();
    this.lastSaved = text;
    this.emit({
      filePath,
      kind,
      text,
      epoch: clear ? this.state.epoch + 1 : this.state.epoch,
      dirty: false,
      saving: false,
      rendering: false,
      image: null,
      diagnostics: [],
      renderError: null,
    });
    void this.renderNow();
  }

  clear(): void {
    this.renderSeq++;
    this.cancelRenderTimer();
    this.lastSaved = "";
    this.emit({
      text: "",
      dirty: false,
      rendering: false,
      image: null,
      diagnostics: [],
      renderError: null,
    });
  }

  setPath(filePath: string): void {
    this.emit({ filePath });
  }

  setExternalText(text: string): void {
    this.lastSaved = text;
    this.emit({ text, dirty: false });
    this.scheduleRender();
  }

  // ------------------------------------------------------------ editing & saving

  onEditorChange(text: string): void {
    if (text === this.state.text) return;
    this.emit({ text, dirty: text !== this.lastSaved });
    this.scheduleRender();
    this.opts.onDirty();
  }

  setSaving(saving: boolean): void {
    this.emit({ saving });
  }

  markSaved(savedText: string): void {
    this.lastSaved = savedText;
    this.emit({ saving: false, dirty: this.state.text !== savedText });
  }

  // ------------------------------------------------------------ rendering

  scheduleRender(): void {
    this.cancelRenderTimer();
    this.renderTimer = window.setTimeout(() => {
      this.renderTimer = null;
      void this.renderNow();
    }, this.opts.getSettings().renderDelayMs);
  }

  /** Immediate re-render (theme change, settings change). */
  rerender(): void {
    void this.renderNow();
  }

  private cancelRenderTimer(): void {
    if (this.renderTimer !== null) {
      window.clearTimeout(this.renderTimer);
      this.renderTimer = null;
    }
  }

  private context(formatOverride?: "svg" | "png") {
    const settings = this.opts.getSettings();
    return {
      theme: this.opts.getTheme(),
      plantuml: {
        server: settings.plantumlServer,
        format: formatOverride ?? settings.plantumlFormat,
      },
    };
  }

  private async renderNow(): Promise<void> {
    const seq = ++this.renderSeq;
    const { text, kind } = this.state;
    if (text.trim() === "") {
      this.emit({
        rendering: false,
        image: null,
        diagnostics: [],
        renderError: null,
      });
      return;
    }
    this.emit({ rendering: true });
    let outcome;
    try {
      outcome = await this.opts.renderers[kind].render(text, this.context());
    } catch (e) {
      outcome = { image: null, diagnostics: [], error: errorMessage(e) };
    }
    if (seq !== this.renderSeq) return; // a newer render superseded this one
    this.emit({
      rendering: false,
      image: outcome.image ?? this.state.image, // keep last good diagram on errors
      diagnostics: outcome.diagnostics,
      renderError: outcome.error ?? null,
    });
  }

  // ------------------------------------------------------------ UI state & editor bridge

  setDiagMode(diagMode: DiagMode): void {
    this.emit({ ui: { ...this.state.ui, diagMode } });
  }

  /** In compact layouts the editor is an overlay; this shows/hides it. */
  toggleEditor(): void {
    this.setEditorOpen(!this.state.ui.editorOpen);
  }

  setEditorOpen(editorOpen: boolean): void {
    this.emit({ ui: { ...this.state.ui, editorOpen } });
  }

  attachEditor(bridge: EditorBridge): void {
    this.bridge = bridge;
  }
  detachEditor(): void {
    this.bridge = null;
  }

  reveal(line: number, column: number): void {
    this.bridge?.reveal(line, column);
  }

  // ------------------------------------------------------------ export

  async exportImage(format: "svg" | "png"): Promise<ExportResult> {
    try {
      const name =
        (this.state.filePath ?? "diagram").split("/").pop() ?? "diagram";
      const baseName = name.replace(/\.[^.]+$/, "");
      if (format === "png" && this.state.image?.format === "png") {
        const path = await this.opts.exportSink.saveBinary(
          baseName,
          "png",
          this.state.image.bytes,
        );
        return { ok: true, path };
      }
      const svgImage = await this.getSvgForExport();
      if (format === "svg") {
        const bytes = new TextEncoder().encode(svgImage.svg)
          .buffer as ArrayBuffer;
        const path = await this.opts.exportSink.saveBinary(
          baseName,
          "svg",
          bytes,
        );
        return { ok: true, path };
      }
      const bytes = await this.opts.rasterizer(
        svgImage.svg,
        svgImage.width,
        svgImage.height,
      );
      const path = await this.opts.exportSink.saveBinary(
        baseName,
        "png",
        bytes,
      );
      return { ok: true, path };
    } catch (e) {
      return { ok: false, error: errorMessage(e) };
    }
  }

  private async getSvgForExport(): Promise<{
    svg: string;
    width: number;
    height: number;
  }> {
    const current = this.state.image;
    if (current?.format === "svg") return current;
    const outcome = await this.opts.renderers[this.state.kind].render(
      this.state.text,
      this.context("svg"),
    );
    if (outcome.image?.format === "svg") return outcome.image;
    const first = outcome.diagnostics[0];
    throw new Error(
      outcome.error ?? first?.message ?? "Fix the diagram before exporting.",
    );
  }

  dispose(): void {
    this.renderSeq++;
    this.cancelRenderTimer();
    this.listeners.clear();
    this.bridge = null;
  }
}
