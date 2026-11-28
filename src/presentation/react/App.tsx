import { Notice } from 'obsidian';
import type { DiagramController } from '../../application/DiagramController';
import { useController } from './useController';
import { Icon } from './Icon';
import { DiagnosticsPanel } from './DiagnosticsPanel';
import { EditorPane } from './EditorPane';
import { ViewerPane } from './ViewerPane';

export function App({ controller, isMobile, onSaveNow }: {
	controller: DiagramController;
	isMobile: boolean;
	onSaveNow(): void;
}) {
	const state = useController(controller);
	const pane = state.ui.mobilePane;

	const exportImage = async (format: 'svg' | 'png') => {
		const result = await controller.exportImage(format);
		if (result.ok) new Notice(`Exported ${result.path}`);
		else new Notice(`Export failed: ${result.error}`);
	};

	const toggleLabel = pane === 'editor' ? 'Show diagram' : 'Show editor';

	return (
		<div className={`dgs-root${isMobile ? ' dgs-mobile' : ''}`} data-pane={pane}>
			<div className="dgs-toolbar">
				<div className="dgs-toolbar-group">
					<span className="dgs-badge">{state.kind === 'dbml' ? 'DBML' : 'PlantUML'}</span>
					<span className={`dgs-status${state.saving ? ' is-saving' : state.dirty ? ' is-dirty' : ''}`}>
						{state.saving ? 'Saving...' : state.dirty ? 'Unsaved' : 'Saved'}
					</span>
				</div>
				<div className="dgs-toolbar-group">
					{isMobile && (
						<button className="clickable-icon" aria-label={toggleLabel} title={toggleLabel}
							onClick={() => controller.toggleMobilePane()}>
							<Icon name={pane === 'editor' ? 'eye' : 'code'} />
						</button>
					)}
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
						fitKey={`${state.filePath ?? ''}:${state.epoch}`} />
				</section>
			</div>
		</div>
	);
}
