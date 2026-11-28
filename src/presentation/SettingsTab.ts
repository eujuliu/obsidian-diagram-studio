import { App, PluginSettingTab, Setting } from "obsidian";
import type DiagramStudioPlugin from "../main";

export class DiagramSettingTab extends PluginSettingTab {
  constructor(
    app: App,
    private plugin: DiagramStudioPlugin,
  ) {
    super(app, plugin);
  }

  display(): void {
    const { containerEl } = this;
    containerEl.empty();

    new Setting(containerEl)
      .setName("PlantUML server")
      .setDesc(
        "Diagram text is sent to this server for rendering. Self-host for private diagrams.",
      )
      .addText((text) =>
        text
          .setPlaceholder("https://www.plantuml.com/plantuml")
          .setValue(this.plugin.settings.plantumlServer)
          .onChange(async (value) => {
            this.plugin.settings.plantumlServer =
              value.trim() || "https://www.plantuml.com/plantuml";
            await this.plugin.saveSettings();
            this.plugin.refreshDiagramViews();
          }),
      );

    new Setting(containerEl)
      .setName("PlantUML render format")
      .setDesc("SVG stays crisp at any zoom level; PNG is a raster image.")
      .addDropdown((dropdown) =>
        dropdown
          .addOption("svg", "SVG")
          .addOption("png", "PNG")
          .setValue(this.plugin.settings.plantumlFormat)
          .onChange(async (value) => {
            this.plugin.settings.plantumlFormat =
              value === "png" ? "png" : "svg";
            await this.plugin.saveSettings();
            this.plugin.refreshDiagramViews();
          }),
      );

    new Setting(containerEl)
      .setName("Auto-save delay")
      .setDesc(
        "Milliseconds after your last keystroke before the file is saved.",
      )
      .addSlider((slider) =>
        slider
          .setLimits(200, 3000, 100)
          .setValue(this.plugin.settings.autoSaveDelayMs)
          .setDynamicTooltip()
          .onChange(async (value) => {
            this.plugin.settings.autoSaveDelayMs = value;
            await this.plugin.saveSettings();
          }),
      );

    new Setting(containerEl)
      .setName("Render delay")
      .setDesc(
        "Milliseconds after your last keystroke before the diagram re-renders.",
      )
      .addSlider((slider) =>
        slider
          .setLimits(100, 2000, 50)
          .setValue(this.plugin.settings.renderDelayMs)
          .setDynamicTooltip()
          .onChange(async (value) => {
            this.plugin.settings.renderDelayMs = value;
            await this.plugin.saveSettings();
          }),
      );
  }
}
