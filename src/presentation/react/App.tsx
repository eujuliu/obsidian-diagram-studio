import { Notice } from 'obsidian';
import type { DiagramController } from '../../application/DiagramController';
import { useController } from './useController';
import { Icon } from './Icon';
import { DiagnosticsPanel } from './DiagnosticsPanel';
import { EditorPane } from './EditorPane';
import { ViewerPane } from './ViewerPane';

export function App({ controller, onSaveNow }: {
  controller: DiagramController;
  onSaveNow(): void;
}) {
  const state = useController(controller);
  const editorOpen = state.ui.editorOpen;

  const exportImage = async (format: 'svg' | 'png') => {
    const result = await controller.exportImage(format);
    if (result.ok) new Notice(`Exported ${result.path}`);
    else new Notice(`Export failed: ${result.error}`);
  };

  const toggleLabel = editorOpen ? 'Show diagram' : 'Edit source';

  return (
    <div className="dgs-root" data-kind={state.kind} data-editor-open={editorOpen ? 'true' : 'false'}>
      <div className="dgs-toolbar">
        <div className="dgs-toolbar-group">
          <span className="dgs-badge">{state.kind === 'dbml' ? 'DBML' : 'PlantUML'}</span>
          <span className={`dgs-status${state.saving ? ' is-saving' : state.dirty ? ' is-dirty' : ''}`}>
            {state.saving ? 'Saving...' : state.dirty ? 'Unsaved' : 'Saved'}
          </span>
        </div>
        <div className="dgs-toolbar-group">
          <button className="clickable-icon dgs-editor-toggle" aria-label={toggleLabel} title={toggleLabel}
            onClick={() => controller.toggleEditor()}>
            <Icon name={editorOpen ? 'eye' : 'code'} />
          </button>
          <button className="clickable-icon" aria-label="Save now" title="Save now"
            disabled={!state.dirty || state.saving} onClick={onSaveNow}>
            <Icon name="save" />
          </button>
          <button className="dgs-text-btn" title="Export diagram as SVG next to this file"
            onClick={() => void exportImage('svg')}>SVG</button>
          <button className="dgs-text-btn" title="Export diagram as PNG next to this file"
            onClick={() => void exportImage('png')}>PNG</button>
        </div>
      </div>
      <div className="dgs-body">
        <section className="dgs-editor-pane" data-diag={state.ui.diagMode}>
          <EditorPane controller={controller} kind={state.kind} text={state.text}
            epoch={state.epoch} diagnostics={state.diagnostics} />
          <DiagnosticsPanel controller={controller} diagnostics={state.diagnostics} mode={state.ui.diagMode} />
        </section>
        <section className="dgs-viewer-pane">
          <ViewerPane image={state.image} rendering={state.rendering} renderError={state.renderError}
            fitKey={`${state.filePath ?? ''}:${state.epoch}`} data-ignore-swipe />
        </section>
      </div>
    </div>
  );
}
