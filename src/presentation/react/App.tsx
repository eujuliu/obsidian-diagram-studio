import { useEffect, useRef } from 'react';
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
  const rootRef = useRef<HTMLDivElement>(null);
  const editorOpen = state.ui.editorOpen;

  useEffect(() => {
    const root = rootRef.current;
    if (!root) return;

    const viewport = window.visualViewport;
    const updateAvailableHeight = () => {
      const top = root.getBoundingClientRect().top;
      const visibleBottom = (viewport?.offsetTop ?? 0) +
        (viewport?.height ?? window.innerHeight);
      const parentHeight = root.parentElement?.clientHeight ?? window.innerHeight;
      // A hidden workspace leaf can report zero height during mount. Leave the
      // CSS percentage fallback in place until the leaf becomes visible.
      if (parentHeight <= 0) return;
      const availableHeight = Math.max(
        0,
        Math.min(parentHeight, visibleBottom - top),
      );
      root.style.setProperty('--dgs-available-height', `${availableHeight}px`);
    };
    const resizeObserver = new ResizeObserver(updateAvailableHeight);
    if (root.parentElement) resizeObserver.observe(root.parentElement);

    updateAvailableHeight();
    viewport?.addEventListener('resize', updateAvailableHeight);
    viewport?.addEventListener('scroll', updateAvailableHeight);
    window.addEventListener('resize', updateAvailableHeight);
    return () => {
      viewport?.removeEventListener('resize', updateAvailableHeight);
      viewport?.removeEventListener('scroll', updateAvailableHeight);
      window.removeEventListener('resize', updateAvailableHeight);
      resizeObserver.disconnect();
      root.style.removeProperty('--dgs-available-height');
    };
  }, []);

  const exportImage = async (format: 'svg' | 'png') => {
    const result = await controller.exportImage(format);
    if (result.ok) new Notice(`Exported ${result.path}`);
    else new Notice(`Export failed: ${result.error}`);
  };

  const toggleLabel = editorOpen ? 'Show diagram' : 'Edit source';

  return (
    <div ref={rootRef} className="dgs-root" data-kind={state.kind} data-editor-open={editorOpen ? 'true' : 'false'}>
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
          <DiagnosticsPanel controller={controller} diagnostics={state.diagnostics} mode={state.ui.diagMode} />
          <EditorPane controller={controller} kind={state.kind} text={state.text}
            epoch={state.epoch} diagnostics={state.diagnostics} />
        </section>
        <section className="dgs-viewer-pane">
          <ViewerPane image={state.image} rendering={state.rendering} renderError={state.renderError}
            fitKey={`${state.filePath ?? ''}:${state.epoch}`} data-ignore-swipe />
        </section>
      </div>
    </div>
  );
}
