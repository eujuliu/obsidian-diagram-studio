import { TFile, TextFileView, WorkspaceLeaf, type TAbstractFile } from 'obsidian';
import { StrictMode } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { DiagramController } from '../application/DiagramController';
import { kindFromExtension } from '../domain/model';
import { DbmlRenderer } from '../infrastructure/dbml/DbmlRenderer';
import { PlantumlRenderer } from '../infrastructure/plantuml/PlantumlRenderer';
import { VaultExportSink } from '../infrastructure/obsidian/VaultExportSink';
import { probeTheme } from '../infrastructure/obsidian/theme';
import { rasterizeSvgToPng } from '../infrastructure/export/rasterize';
import type DiagramStudioPlugin from '../main';
import { App } from './react/App';

export const VIEW_TYPE_DIAGRAM = 'diagram-studio';

/**
 * TextFileView gives us file loading, switching, renaming and final save-on-close.
 * Per the docs, auto-save is implemented by the editor: every change schedules
 * a debounced this.save(); getViewData()/setViewData() bridge to the controller.
 */
export class DiagramView extends TextFileView {
  readonly controller: DiagramController;
  private root: Root | null = null;
  private saveTimer: number | null = null;

  constructor(leaf: WorkspaceLeaf, private plugin: DiagramStudioPlugin) {
    super(leaf);
    this.controller = new DiagramController({
      renderers: { dbml: new DbmlRenderer(), plantuml: new PlantumlRenderer() },
      exportSink: new VaultExportSink(this.app.vault, () => this.file),
      rasterizer: rasterizeSvgToPng,
      getSettings: () => this.plugin.settings,
      getTheme: probeTheme,
      onDirty: () => this.scheduleAutoSave(),
    });
  }

  getViewType(): string { return VIEW_TYPE_DIAGRAM; }
  getIcon(): string { return this.controller.getState().kind === 'dbml' ? 'database' : 'workflow'; }
  getDisplayText(): string { return this.file?.name ?? 'Diagram'; }

  getViewData(): string { return this.controller.getState().text; }

  setViewData(data: string, clear: boolean): void {
    if (clear && this.saveTimer !== null) {
      window.clearTimeout(this.saveTimer);
      this.saveTimer = null;
    }
    this.controller.loadFile(this.file?.path ?? null, kindFromExtension(this.file?.extension), data, clear);
  }

  clear(): void { this.controller.clear(); }

  async onOpen(): Promise<void> {
    this.contentEl.addClass('dgs-view');
    this.root = createRoot(this.contentEl);
    this.root.render(
      <StrictMode>
        <App controller={this.controller} onSaveNow={() => void this.save()} />
      </StrictMode>,
    );
    this.registerEvent(this.app.vault.on('modify', (file) => { void this.onExternalModify(file); }));
    this.register(() => {
      if (this.saveTimer !== null) window.clearTimeout(this.saveTimer);
      this.controller.dispose();
    });
  }

  async onClose(): Promise<void> {
    this.root?.unmount();
    this.root = null;
  }

  async onRename(file: TFile): Promise<void> {
    await super.onRename(file);
    this.controller.setPath(file.path);
  }

  async save(clear?: boolean): Promise<void> {
    const saved = this.getViewData();
    this.controller.setSaving(true);
    try {
      await super.save(clear);
      this.controller.markSaved(saved);
    } catch (e) {
      this.controller.setSaving(false);
      throw e;
    }
  }

  private async onExternalModify(file: TAbstractFile): Promise<void> {
    if (!(file instanceof TFile) || file !== this.file) return;
    const disk = await this.app.vault.cachedRead(file);
    if (disk !== this.controller.getState().text) {
      this.data = disk;
      this.controller.setExternalText(disk);
    }
  }

  private scheduleAutoSave(): void {
    if (this.saveTimer !== null) window.clearTimeout(this.saveTimer);
    this.saveTimer = window.setTimeout(() => {
      this.saveTimer = null;
      void this.save();
    }, this.plugin.settings.autoSaveDelayMs);
  }
}
