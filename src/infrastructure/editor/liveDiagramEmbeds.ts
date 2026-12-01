import { syntaxTree } from "@codemirror/language";
import { Prec, RangeSetBuilder } from "@codemirror/state";
import {
  Decoration,
  EditorView,
  ViewPlugin,
  WidgetType,
  type DecorationSet,
  type ViewUpdate,
} from "@codemirror/view";
import {
  editorInfoField,
  editorLivePreviewField,
  TFile,
  type App,
  type EventRef,
} from "obsidian";
import type { DiagramImage } from "../../domain/model";
import {
  mountDiagramViewer,
  type MountedEmbedViewer,
} from "../../presentation/react/mountDiagramViewer";

const EMBED_PATTERN = /!\[\[([^\]\n]+)\]\]|!\[[^\]\n]*\]\(([^)\n]+)\)/g;
const CODE_NODES = new Set([
  "CodeBlock",
  "CodeMark",
  "CodeText",
  "FencedCode",
  "InlineCode",
  "IndentedCode",
]);

export interface EmbeddedDiagramResult {
  file: TFile | null;
  image: DiagramImage | null;
  error: string | null;
}

export type RenderEmbeddedDiagram = (
  linkPath: string,
  sourcePath: string,
) => Promise<EmbeddedDiagramResult>;

function parseLink(match: RegExpExecArray): string | null {
  const raw = match[1] ?? match[2];
  return raw?.trim().replace(/^<|>$/g, "") || null;
}

function cursorTouches(view: EditorView, from: number, to: number): boolean {
  return view.state.selection.ranges.some((range) =>
    range.empty
      ? range.head >= from && range.head <= to
      : range.from < to && range.to > from,
  );
}

function buildDecorations(
  app: App,
  render: RenderEmbeddedDiagram,
  view: EditorView,
): DecorationSet {
  if (!(view.state.field(editorLivePreviewField, false) ?? false)) {
    return Decoration.none;
  }
  const sourcePath = view.state.field(editorInfoField, false)?.file?.path;
  if (!sourcePath) return Decoration.none;

  const builder = new RangeSetBuilder<Decoration>();
  const tree = syntaxTree(view.state);
  const visited = new Set<number>();
  for (const visible of view.visibleRanges) {
    const first = view.state.doc.lineAt(visible.from).number;
    const last = view.state.doc.lineAt(visible.to).number;
    for (let n = first; n <= last; n++) {
      if (visited.has(n)) continue;
      visited.add(n);
      const line = view.state.doc.line(n);
      EMBED_PATTERN.lastIndex = 0;
      let match: RegExpExecArray | null;
      while ((match = EMBED_PATTERN.exec(line.text)) !== null) {
        const linkPath = parseLink(match);
        if (!linkPath) continue;
        const from = line.from + match.index;
        const to = from + match[0].length;
        if (cursorTouches(view, from, to)) continue;

        let isCode = false;
        for (let node = tree.resolveInner(from); node; node = node.parent!) {
          if (CODE_NODES.has(node.name)) {
            isCode = true;
            break;
          }
          if (!node.parent) break;
        }
        if (isCode) continue;

        builder.add(
          from,
          to,
          Decoration.replace({
            widget: new LiveDiagramWidget(app, render, linkPath, sourcePath),
          }),
        );
      }
    }
  }
  return builder.finish();
}

class LiveDiagramWidget extends WidgetType {
  private viewer: MountedEmbedViewer | null = null;
  private eventRef: EventRef | null = null;
  private renderSequence = 0;
  private filePath: string | null = null;

  constructor(
    private app: App,
    private renderEmbedded: RenderEmbeddedDiagram,
    private linkPath: string,
    private sourcePath: string,
  ) {
    super();
  }

  eq(other: WidgetType): boolean {
    return (
      other instanceof LiveDiagramWidget &&
      other.linkPath === this.linkPath &&
      other.sourcePath === this.sourcePath
    );
  }

  toDOM(): HTMLElement {
    const container = document.createElement("span");
    container.className = "dgs-live-diagram-embed";
    this.viewer = mountDiagramViewer(
      container,
      {
        image: null,
        rendering: true,
        renderError: null,
        fitKey: this.linkPath,
      },
      "dgs-live-diagram-viewer-host",
    );
    void this.render();
    return container;
  }

  destroy(): void {
    this.renderSequence++;
    if (this.eventRef) this.app.vault.offref(this.eventRef);
    this.eventRef = null;
    this.viewer?.destroy();
    this.viewer = null;
  }

  ignoreEvent(_event: Event): boolean {
    return true;
  }

  private async render(): Promise<void> {
    const sequence = ++this.renderSequence;
    this.viewer?.update({
      image: null,
      rendering: true,
      renderError: null,
      fitKey: this.filePath ?? this.linkPath,
    });
    try {
      const result = await this.renderEmbedded(this.linkPath, this.sourcePath);
      if (sequence !== this.renderSequence || !this.viewer) return;
      if (result.file && result.file.path !== this.filePath) {
        if (this.eventRef) this.app.vault.offref(this.eventRef);
        this.filePath = result.file.path;
        this.eventRef = this.app.vault.on("modify", (file) => {
          if (file instanceof TFile && file.path === this.filePath) void this.render();
        });
      }
      this.viewer.update({
        image: result.image,
        rendering: false,
        renderError: result.error,
        fitKey: result.file
          ? `${result.file.path}:${result.file.stat.mtime}:${result.file.stat.size}`
          : this.linkPath,
      });
    } catch (error) {
      if (sequence !== this.renderSequence || !this.viewer) return;
      this.viewer.update({
        image: null,
        rendering: false,
        renderError:
          error instanceof Error ? error.message : "Could not render diagram.",
        fitKey: this.filePath ?? this.linkPath,
      });
    }
  }
}

export function createLiveDiagramEmbedExtension(
  app: App,
  renderEmbedded: RenderEmbeddedDiagram,
) {
  return Prec.highest(
    ViewPlugin.fromClass(
      class {
        decorations: DecorationSet;

        constructor(view: EditorView) {
          this.decorations = buildDecorations(app, renderEmbedded, view);
        }

        update(update: ViewUpdate): void {
          if (update.docChanged || update.viewportChanged || update.selectionSet) {
            this.decorations = buildDecorations(app, renderEmbedded, update.view);
          }
        }
      },
      { decorations: (plugin) => plugin.decorations },
    ),
  );
}
