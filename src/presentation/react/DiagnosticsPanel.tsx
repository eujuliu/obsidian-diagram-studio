import type { DiagramController } from '../../application/DiagramController';
import type { DiagMode, DiagramDiagnostic } from '../../domain/model';
import { Icon } from './Icon';

export function DiagnosticsPanel({ controller, diagnostics, mode }: {
  controller: DiagramController;
  diagnostics: DiagramDiagnostic[];
  mode: DiagMode;
}) {
  const errors = diagnostics.filter((d) => d.severity === 'error').length;
  const warnings = diagnostics.length - errors;
  const summary = diagnostics.length === 0
    ? 'No problems'
    : `${errors} error${errors === 1 ? '' : 's'} / ${warnings} warning${warnings === 1 ? '' : 's'}`;

  return (
    <div className="dgs-diag" data-mode={mode}>
      <div className="dgs-diag-header">
        <Icon name={diagnostics.length === 0 ? 'check' : 'alert-triangle'} />
        <span className={`dgs-diag-summary${errors > 0 ? ' has-errors' : ''}`}>{summary}</span>
        <span className="dgs-spacer" />
        <button className="clickable-icon"
          aria-label={mode === 'collapsed' ? 'Expand diagnostics' : 'Collapse diagnostics'}
          title={mode === 'collapsed' ? 'Expand diagnostics' : 'Collapse diagnostics'}
          disabled={mode === 'max'}
          onClick={() => controller.setDiagMode(mode === 'collapsed' ? 'normal' : 'collapsed')}>
          <Icon name={mode === 'collapsed' ? 'chevron-down' : 'chevron-up'} />
        </button>
        <button className="clickable-icon"
          aria-label={mode === 'max' ? 'Restore diagnostics' : 'Maximize diagnostics'}
          title={mode === 'max' ? 'Restore diagnostics' : 'Maximize diagnostics'}
          onClick={() => controller.setDiagMode(mode === 'max' ? 'normal' : 'max')}>
          <Icon name={mode === 'max' ? 'minimize-2' : 'maximize-2'} />
        </button>
      </div>
      {mode !== 'collapsed' && (
        <ul className="dgs-diag-list">
          {diagnostics.map((d, i) => (
            <li key={i}>
              <button className="dgs-diag-item"
                onClick={() => {
                  if (mode === 'max') controller.setDiagMode('normal');
                  controller.reveal(d.line, d.column);
                }}>
                <span className={`dgs-diag-sev ${d.severity}`} />
                <span className="dgs-diag-msg">{d.message}</span>
                <span className="dgs-diag-loc">Ln {d.line}, Col {d.column}</span>
              </button>
            </li>
          ))}
          {diagnostics.length === 0 && (
            <li className="dgs-diag-empty">Diagnostics appear here while you type.</li>
          )}
        </ul>
      )}
    </div>
  );
}
