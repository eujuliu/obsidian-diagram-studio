import { MarkdownRenderChild, TFile, type App } from "obsidian";
import type { DiagramImage } from "../../domain/model";
import {
  mountDiagramViewer,
  type MountedEmbedViewer,
} from "../../presentation/react/mountDiagramViewer";

export const DIAGRAM_EXTENSIONS = ["dbml", "xdbml", "puml", "plantuml"];

export interface EmbeddedDiagramResult {
  file: TFile | null;
  image: DiagramImage | null;
  error: string | null;
}

export type RenderEmbeddedDiagram = (
  linkPath: string,
  sourcePath: string,
) => Promise<EmbeddedDiagramResult>;

/**
 * Context Obsidian hands to an embed creator. Only the fields this plugin
 * needs are declared; the real object also carries `showInline` and `depth`.
 */
export interface EmbedRenderContext {
  app: App;
  linktext: string;
  sourcePath: string;
  containerEl: HTMLElement;
  displayMode: boolean;
}

export type EmbedCreator = (
  context: EmbedRenderContext,
  file: TFile,
  subpath: string,
) => MarkdownRenderChild;

/**
 * `App.embedRegistry` is how Obsidian resolves `![[file.ext]]` into a render
 * child. It is not part of the public typings, so keep this surface minimal.
 */
interface EmbedRegistryLike {
  registerExtensions(extensions: string[], creator: EmbedCreator): void;
  unregisterExtensions(extensions: string[]): void;
}

function getEmbedRegistry(app: App): EmbedRegistryLike | null {
  const registry = (app as unknown as { embedRegistry?: EmbedRegistryLike })
    .embedRegistry;
  return registry && typeof registry.registerExtensions === "function"
    ? registry
    : null;
}

/**
 * Register a zoomable diagram viewer for `![[diagram.dbml]]` /
 * `![[diagram.puml]]` embeds. Reading mode and Live Preview both resolve
 * embeds through the registry, so a single registration covers both (the
 * markdown post processor only sees Reading mode).
 *
 * Returns a cleanup function, or `null` when the registry is unavailable.
 */
export function registerDiagramEmbeds(
  app: App,
  render: RenderEmbeddedDiagram,
): (() => void) | null {
  const registry = getEmbedRegistry(app);
  if (!registry) return null;

  const creator: EmbedCreator = (context) =>
    new DiagramEmbedChild(
      app,
      context.containerEl,
      context.linktext,
      context.sourcePath,
      render,
    );

  try {
    registry.registerExtensions(DIAGRAM_EXTENSIONS, creator);
  } catch (error) {
    console.error("[Diagram Studio] Could not register diagram embeds", error);
    return null;
  }

  return () => registry.unregisterExtensions(DIAGRAM_EXTENSIONS);
}

/**
 * Renders one embedded diagram. It is a `MarkdownRenderChild` so Obsidian
 * unloads it (and the React viewer) when the embed is detached or the note
 * closes.
 */
export class DiagramEmbedChild extends MarkdownRenderChild {
  private viewer: MountedEmbedViewer | null = null;
  private sourceFile: TFile | null = null;
  private renderSequence = 0;

  constructor(
    private app: App,
    containerEl: HTMLElement,
    private linkPath: string,
    private sourcePath: string,
    private renderEmbed: RenderEmbeddedDiagram,
  ) {
    super(containerEl);
  }

  /** Obsidian's embed loaders call `loadFile()`; `addChild` may have loaded us. */
  async loadFile(): Promise<void> {
    this.load();
  }

  onload(): void {
    // `interactive-child` keeps Obsidian's Live Preview click handler from
    // moving the cursor onto the embed line, which would replace the viewer
    // with the raw `![[...]]` text mid-gesture.
    this.containerEl.addClass("dgs-diagram-embed", "interactive-child");
    this.viewer = mountDiagramViewer(
      this.containerEl,
      {
        image: null,
        rendering: true,
        renderError: null,
        fitKey: this.linkPath,
      },
      { onOpenSource: () => this.openSource() },
    );
    this.registerEvent(
      this.app.vault.on("modify", (file) => {
        if (file instanceof TFile && file.path === this.sourceFile?.path) {
          void this.refresh();
        }
      }),
    );
    void this.refresh();
  }

  onunload(): void {
    this.renderSequence++;
    this.viewer?.destroy();
    this.viewer = null;
  }

  /** Opens the embedded diagram file in its own tab (the embed stays visible). */
  private openSource(): void {
    void this.app.workspace.openLinkText(this.linkPath, this.sourcePath, "tab");
  }

  private async refresh(): Promise<void> {
    const sequence = ++this.renderSequence;
    this.viewer?.update({
      image: null,
      rendering: true,
      renderError: null,
      fitKey: this.linkPath,
    });
    try {
      const result = await this.renderEmbed(this.linkPath, this.sourcePath);
      if (sequence !== this.renderSequence || !this.viewer) return;
      this.sourceFile = result.file;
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
        fitKey: this.linkPath,
      });
    }
  }
}
