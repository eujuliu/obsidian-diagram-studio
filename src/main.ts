import {
  MarkdownRenderChild,
  Notice,
  normalizePath,
  Plugin,
  TFile,
  TFolder,
  type App,
} from "obsidian";
import { DiagramView, VIEW_TYPE_DIAGRAM } from "./presentation/DiagramView";
import { DiagramSettingTab } from "./presentation/SettingsTab";
import {
  DEFAULT_SETTINGS,
  TEMPLATES,
  kindFromExtension,
  type DiagramKind,
  type DiagramSettings,
} from "./domain/model";
import { PlantumlRenderer } from "./infrastructure/plantuml/PlantumlRenderer";
import { probeTheme } from "./infrastructure/obsidian/theme";
import { DbmlRenderer } from "./infrastructure/dbml/DbmlRenderer";
import type { DiagramRenderer } from "./domain/ports";
import {
  createLiveDiagramEmbedExtension,
  type EmbeddedDiagramResult,
} from "./infrastructure/editor/liveDiagramEmbeds";
import {
  mountDiagramViewer,
  type MountedEmbedViewer,
} from "./presentation/react/mountDiagramViewer";

export default class DiagramStudioPlugin extends Plugin {
  settings: DiagramSettings = DEFAULT_SETTINGS;
  private readonly renderers: Record<DiagramKind, DiagramRenderer> = {
    dbml: new DbmlRenderer(),
    plantuml: new PlantumlRenderer(),
  };

  async onload(): Promise<void> {
    await this.loadSettings();

    this.registerMarkdownPostProcessor((element, context) => {
      const embeds = Array.from(
        element.querySelectorAll<HTMLElement>(".internal-embed[src]"),
      );
      for (const embed of embeds) {
        const linkPath = embed.getAttribute("src");
        if (!linkPath || !this.isDiagramPath(linkPath)) continue;
        if (embed.dataset.dgsViewerMounted) continue;
        embed.dataset.dgsViewerMounted = "true";
        const viewerContainer = document.createElement("div");
        viewerContainer.className = "dgs-markdown-diagram";
        embed.replaceWith(viewerContainer);
        context.addChild(
          new ReadingDiagramEmbed(
            this.app,
            viewerContainer,
            linkPath,
            context.sourcePath,
            (path, sourcePath) => this.renderEmbeddedDiagram(path, sourcePath),
          ),
        );
      }
    });
    this.registerEditorExtension(
      createLiveDiagramEmbedExtension(
        this.app,
        (path, sourcePath) => this.renderEmbeddedDiagram(path, sourcePath),
      ),
    );

    this.registerView(
      VIEW_TYPE_DIAGRAM,
      (leaf) => new DiagramView(leaf, this, this.renderers),
    );
    this.registerExtensions(
      ["dbml", "xdbml", "puml", "plantuml"],
      VIEW_TYPE_DIAGRAM,
    );
    this.addSettingTab(new DiagramSettingTab(this.app, this));

    this.addCommand({
      id: "create-dbml",
      name: "Create new DBML diagram",
      callback: () => void this.createDiagram("dbml"),
    });
    this.addCommand({
      id: "create-plantuml",
      name: "Create new PlantUML diagram",
      callback: () => void this.createDiagram("plantuml"),
    });
    this.addCommand({
      id: "toggle-pane",
      name: "Toggle editor panel",
      checkCallback: (checking) => {
        const view = this.getActiveDiagramView();
        if (!view) return false;
        if (!checking) view.controller.toggleEditor();
        return true;
      },
    });
    this.addCommand({
      id: "save-diagram",
      name: "Save diagram now",
      checkCallback: (checking) => {
        const view = this.getActiveDiagramView();
        if (!view) return false;
        if (!checking) void view.save();
        return true;
      },
    });
    this.addCommand({
      id: "export-svg",
      name: "Export diagram as SVG",
      checkCallback: (checking) => {
        const view = this.getActiveDiagramView();
        if (!view) return false;
        if (!checking) void this.exportActive("svg");
        return true;
      },
    });
    this.addCommand({
      id: "export-png",
      name: "Export diagram as PNG",
      checkCallback: (checking) => {
        const view = this.getActiveDiagramView();
        if (!view) return false;
        if (!checking) void this.exportActive("png");
        return true;
      },
    });

    this.registerEvent(
      this.app.workspace.on("file-menu", (menu, file) => {
        if (!(file instanceof TFolder)) return;
        menu.addItem((item) =>
          item
            .setTitle("New DBML diagram")
            .setIcon("database")
            .onClick(() => void this.createDiagram("dbml", file)),
        );
        menu.addItem((item) =>
          item
            .setTitle("New PlantUML diagram")
            .setIcon("workflow")
            .onClick(() => void this.createDiagram("plantuml", file)),
        );
      }),
    );

    this.registerEvent(
      this.app.workspace.on("css-change", () => this.refreshDiagramViews()),
    );
  }

  async loadSettings(): Promise<void> {
    this.settings = Object.assign({}, DEFAULT_SETTINGS, await this.loadData());
  }

  async saveSettings(): Promise<void> {
    await this.saveData(this.settings);
  }

  getActiveDiagramView(): DiagramView | null {
    return this.app.workspace.getActiveViewOfType(DiagramView);
  }

  refreshDiagramViews(): void {
    this.app.workspace.iterateAllLeaves((leaf) => {
      if (leaf.view instanceof DiagramView) leaf.view.controller.rerender();
    });
  }

  private isDiagramPath(path: string): boolean {
    const clean = path.split("|", 1)[0]?.split("#", 1)[0] ?? "";
    const extension = clean.split("/").pop()?.split(".").pop()?.toLowerCase();
    return ["dbml", "xdbml", "puml", "plantuml"].includes(extension ?? "");
  }

  async renderEmbeddedDiagram(
    rawPath: string,
    sourcePath: string,
  ): Promise<EmbeddedDiagramResult> {
    const linkPath = rawPath.split("|", 1)[0]?.split("#", 1)[0]?.trim() ?? "";
    let file = this.app.metadataCache.getFirstLinkpathDest(linkPath, sourcePath);
    if (!file) {
      try {
        const decoded = decodeURIComponent(linkPath);
        if (decoded !== linkPath) {
          file = this.app.metadataCache.getFirstLinkpathDest(decoded, sourcePath);
        }
      } catch {
        // Keep the unresolved result; the DOM widget will show a readable message.
      }
    }
    if (!(file instanceof TFile)) {
      return { file: null, image: null, error: `Diagram not found: ${linkPath}` };
    }

    const extension = file.extension.toLowerCase();
    if (!["dbml", "xdbml", "puml", "plantuml"].includes(extension)) {
      return { file, image: null, error: "Unsupported diagram type." };
    }

    try {
      const source = await this.app.vault.cachedRead(file);
      const outcome = await this.renderers[kindFromExtension(extension)].render(
        source,
        {
          theme: probeTheme(),
          // Embeds need SVG regardless of the configured export format.
          plantuml: {
            server: this.settings.plantumlServer,
            format: "svg",
          },
        },
      );
      if (outcome.image?.format === "svg") {
        return { file, image: outcome.image, error: null };
      }
      return {
        file,
        image: null,
        error:
          outcome.error ??
          outcome.diagnostics[0]?.message ??
          "Could not render diagram.",
      };
    } catch (error) {
      return {
        file,
        image: null,
        error: error instanceof Error ? error.message : "Could not render diagram.",
      };
    }
  }

  async createDiagram(kind: DiagramKind, folder?: TFolder): Promise<void> {
    try {
      const target =
        folder ??
        this.app.workspace.getActiveFile()?.parent ??
        this.app.vault.getRoot();
      const ext = kind === "dbml" ? "dbml" : "puml";
      const prefix = target.path === "/" ? "" : `${target.path}/`;
      let path = normalizePath(`${prefix}Diagram.${ext}`);
      let i = 1;
      while (this.app.vault.getAbstractFileByPath(path)) {
        path = normalizePath(`${prefix}Diagram ${i}.${ext}`);
        i++;
      }
      const file = await this.app.vault.create(path, TEMPLATES[kind]);
      await this.app.workspace.getLeaf(false).openFile(file);
    } catch (e) {
      new Notice(
        `Could not create diagram: ${e instanceof Error ? e.message : String(e)}`,
      );
    }
  }

  private async exportActive(format: "svg" | "png"): Promise<void> {
    const view = this.getActiveDiagramView();
    if (!view) return;
    const result = await view.controller.exportImage(format);
    new Notice(
      result.ok ? `Exported ${result.path}` : `Export failed: ${result.error}`,
    );
  }
}

type EmbedRenderer = (
  path: string,
  sourcePath: string,
) => Promise<EmbeddedDiagramResult>;

class ReadingDiagramEmbed extends MarkdownRenderChild {
  private viewer: MountedEmbedViewer | null = null;
  private sourceFile: TFile | null = null;
  private renderSequence = 0;

  constructor(
    app: App,
    container: HTMLElement,
    private linkPath: string,
    private sourcePath: string,
    private renderEmbed: EmbedRenderer,
  ) {
    super(container);
    this.registerEvent(
      app.vault.on("modify", (file) => {
        if (file instanceof TFile && file.path === this.sourceFile?.path) {
          void this.refresh();
        }
      }),
    );
  }

  onload(): void {
    this.containerEl.classList.add("dgs-markdown-diagram");
    this.viewer = mountDiagramViewer(this.containerEl, {
      image: null,
      rendering: true,
      renderError: null,
      fitKey: this.linkPath,
    });
    void this.refresh();
  }

  onunload(): void {
    this.renderSequence++;
    this.viewer?.destroy();
    this.viewer = null;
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
