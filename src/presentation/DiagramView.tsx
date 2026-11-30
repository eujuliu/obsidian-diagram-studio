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

function trace(event: string, details: Record<string, unknown> = {}): void {
  console.info('[Diagram Studio]', new Date().toISOString(), event, details);
}

/**
 * TextFileView gives us file loading, switching, renaming and final save-on-close.
 * Per the docs, auto-save is implemented by the editor: every change schedules
 * a debounced this.save(); getViewData()/setViewData() bridge to the controller.
 */
export class DiagramView extends TextFileView {
  readonly controller: DiagramController;
  private root: Root | null = null;
  private saveTimer: number | null = null;
  private externalModifyTimer: number | null = null;
  private externalModifySeq = 0;
  private loadSeq = 0;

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
    trace('set-view-data', {
      path: this.file?.path ?? null,
      clear,
      length: data.length,
    });
    this.cancelExternalModifyRead();
    const seq = ++this.loadSeq;
    if (clear && this.saveTimer !== null) {
      window.clearTimeout(this.saveTimer);
      this.saveTimer = null;
    }
    const file = this.file;
    if (clear && file) {
      // TextFileView's initial read can finish after a rapid mobile file switch.
      // Re-read the file that is currently assigned to this view and accept it
      // only if no subsequent load/clear superseded this request.
      void this.loadCurrentFile(file, data, seq);
      return;
    }
    this.controller.loadFile(this.file?.path ?? null, kindFromExtension(this.file?.extension), data, clear);
  }

  clear(): void {
    trace('clear-view', { path: this.file?.path ?? null });
    this.loadSeq++;
    this.cancelExternalModifyRead();
    if (this.saveTimer !== null) {
      window.clearTimeout(this.saveTimer);
      this.saveTimer = null;
    }
    this.controller.clear();
  }

  async onOpen(): Promise<void> {
    this.contentEl.addClass('dgs-view');
    this.root = createRoot(this.contentEl);
    this.root.render(
      <StrictMode>
        <App controller={this.controller} onSaveNow={() => void this.save()} />
      </StrictMode>,
    );
    this.register(() => {
      if (this.saveTimer !== null) window.clearTimeout(this.saveTimer);
      this.loadSeq++;
      this.cancelExternalModifyRead();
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
    trace('save-start', {
      path: this.file?.path ?? null,
      length: saved.length,
      clear: clear ?? false,
    });
    this.controller.setSaving(true);
    try {
      await super.save(clear);
      this.controller.markSaved(saved);
      trace('save-finish', {
        path: this.file?.path ?? null,
        savedLength: saved.length,
        currentLength: this.getViewData().length,
      });
    } catch (e) {
      this.controller.setSaving(false);
      trace('save-failed', {
        path: this.file?.path ?? null,
        error: e instanceof Error ? e.message : String(e),
      });
      throw e;
    }
  }

  /**
   * TextFileView's own onModify starts an unsequenced async read, which can
   * deliver stale data after a later mobile sync/write. Override it so there
   * is only one, guarded reload path for this view.
   */
  onModify(file: TAbstractFile): void {
    if (!(file instanceof TFile) || file !== this.file) return;
    trace('vault-modify', {
      path: file.path,
      saving: this.controller.getState().saving,
      dirty: this.controller.getState().dirty,
      currentLength: this.getViewData().length,
    });

    // Mobile vaults can emit several modify events while a file is being
    // replaced/synced. Coalesce them and discard stale reads/local conflicts.
    this.cancelExternalModifyRead();
    const seq = this.externalModifySeq;
    this.scheduleExternalModifyRead(file, seq);
  }

  private async loadCurrentFile(file: TFile, receivedData: string, seq: number): Promise<void> {
    try {
      const disk = await this.app.vault.read(file);
      if (seq !== this.loadSeq || file !== this.file) {
        trace('load-read-discarded', {
          path: file.path,
          receivedLength: receivedData.length,
          diskLength: disk.length,
        });
        return;
      }
      trace('load-read-finished', {
        path: file.path,
        receivedLength: receivedData.length,
        diskLength: disk.length,
        differsFromObsidianRead: disk !== receivedData,
      });
      this.data = disk;
      this.controller.loadFile(file.path, kindFromExtension(file.extension), disk, true);
    } catch (error) {
      if (seq !== this.loadSeq || file !== this.file) return;
      trace('load-read-failed', {
        path: file.path,
        fallbackLength: receivedData.length,
        error: error instanceof Error ? error.message : String(error),
      });
      this.data = receivedData;
      this.controller.loadFile(
        file.path,
        kindFromExtension(file.extension),
        receivedData,
        true,
      );
    }
  }

  private async readExternalModify(file: TFile, seq: number): Promise<void> {
    if (seq !== this.externalModifySeq || file !== this.file) {
      trace('vault-read-discarded', { path: file.path, reason: 'superseded' });
      return;
    }
    if (this.controller.getState().saving) {
      trace('vault-read-deferred', { path: file.path, reason: 'save-in-progress' });
      this.scheduleExternalModifyRead(file, seq);
      return;
    }

    try {
      const disk = await this.app.vault.read(file);
      if (
        seq !== this.externalModifySeq ||
        file !== this.file
      ) {
        trace('vault-read-discarded', { path: file.path, reason: 'superseded' });
        return;
      }
      if (this.controller.getState().saving) {
        trace('vault-read-deferred', { path: file.path, reason: 'save-started-during-read' });
        this.scheduleExternalModifyRead(file, seq);
        return;
      }
      if (this.controller.getState().dirty) {
        trace('vault-read-discarded', { path: file.path, reason: 'local-edits', diskLength: disk.length });
        return;
      }
      trace('vault-read-finished', {
        path: file.path,
        diskLength: disk.length,
        currentLength: this.getViewData().length,
        changed: disk !== this.getViewData(),
      });
      if (disk !== this.controller.getState().text) {
        this.data = disk;
        this.controller.setExternalText(disk);
      }
    } catch (error) {
      trace('vault-read-failed', {
        path: file.path,
        error: error instanceof Error ? error.message : String(error),
      });
      console.error("Diagram Studio: failed to read modified diagram", error);
    }
  }

  private scheduleExternalModifyRead(file: TFile, seq: number): void {
    this.externalModifyTimer = window.setTimeout(() => {
      this.externalModifyTimer = null;
      void this.readExternalModify(file, seq);
    }, 150);
  }

  private cancelExternalModifyRead(): void {
    this.externalModifySeq++;
    if (this.externalModifyTimer !== null) {
      window.clearTimeout(this.externalModifyTimer);
      this.externalModifyTimer = null;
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
