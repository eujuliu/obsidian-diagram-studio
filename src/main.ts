import { Notice, normalizePath, Plugin, TFolder } from "obsidian";
import { DiagramView, VIEW_TYPE_DIAGRAM } from "./presentation/DiagramView";
import { DiagramSettingTab } from "./presentation/SettingsTab";
import {
  DEFAULT_SETTINGS,
  TEMPLATES,
  type DiagramKind,
  type DiagramSettings,
} from "./domain/model";

export default class DiagramStudioPlugin extends Plugin {
  settings: DiagramSettings = DEFAULT_SETTINGS;

  async onload(): Promise<void> {
    await this.loadSettings();

    this.registerView(VIEW_TYPE_DIAGRAM, (leaf) => new DiagramView(leaf, this));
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

    // Right-click (long-press on mobile) on a folder -> create a new diagram file.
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

    // Re-render diagrams when the Obsidian theme (dark/light) or CSS changes.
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
