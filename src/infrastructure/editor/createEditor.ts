import { Compartment, EditorState } from '@codemirror/state';
import {
	EditorView, drawSelection, dropCursor, highlightActiveLine, highlightSpecialChars, keymap, lineNumbers,
} from '@codemirror/view';
import { defaultKeymap, history, historyKeymap, indentWithTab } from '@codemirror/commands';
import { bracketMatching, defaultHighlightStyle, HighlightStyle, indentOnInput, syntaxHighlighting } from '@codemirror/language';
import { closeBrackets, closeBracketsKeymap } from '@codemirror/autocomplete';
import { highlightSelectionMatches, searchKeymap } from '@codemirror/search';
import { forceLinting, linter, type Diagnostic as CmDiagnostic } from '@codemirror/lint';
import { tags } from '@lezer/highlight';
import type { DiagramDiagnostic, DiagramKind } from '../../domain/model';
import { languageFor } from './languages';

export interface DiagramEditor {
	view: EditorView;
	setKind(kind: DiagramKind): void;
	resetDocument(text: string, kind: DiagramKind): void;
	refreshDiagnostics(): void;
	reveal(line: number, column: number): void;
	destroy(): void;
}

// Colors follow the Obsidian theme via CSS variables (dark & light for free).
const highlight = HighlightStyle.define([
	{ tag: tags.keyword, color: 'var(--code-keyword)' },
	{ tag: [tags.typeName, tags.className], color: 'var(--code-function)' },
	{ tag: tags.string, color: 'var(--code-string)' },
	{ tag: tags.comment, color: 'var(--code-comment)', fontStyle: 'italic' },
	{ tag: [tags.number, tags.atom], color: 'var(--code-value)' },
	{ tag: tags.operator, color: 'var(--code-operator)' },
	{ tag: tags.meta, color: 'var(--code-important)' },
	{ tag: tags.propertyName, color: 'var(--code-property)' },
]);

const editorTheme = EditorView.theme({
	'&': { height: '100%', backgroundColor: 'var(--background-primary)', color: 'var(--text-normal)', fontSize: 'var(--font-ui-medium)' },
	'.cm-scroller': { fontFamily: 'var(--font-monospace)', lineHeight: '1.5' },
	'.cm-content': { caretColor: 'var(--text-normal)' },
	'.cm-gutters': { backgroundColor: 'var(--background-primary)', color: 'var(--text-faint)', border: 'none' },
	'.cm-activeLine': { backgroundColor: 'var(--background-primary-alt)' },
	'.cm-activeLineGutter': { backgroundColor: 'transparent', color: 'var(--text-muted)' },
	'&.cm-focused': { outline: 'none' },
	'.cm-cursor, .cm-dropCursor': { borderLeftColor: 'var(--text-normal)' },
	'&.cm-focused .cm-selectionBackground, .cm-selectionBackground, .cm-content ::selection': { backgroundColor: 'var(--text-selection)' },
	'.cm-selectionMatch': { backgroundColor: 'var(--text-highlight-bg)' },
	'.cm-panels': { backgroundColor: 'var(--background-secondary)', color: 'var(--text-normal)' },
	'.cm-tooltip': { backgroundColor: 'var(--background-secondary)', color: 'var(--text-normal)', border: '1px solid var(--background-modifier-border)' },
	'.cm-lintRange-error': { backgroundImage: 'none', textDecoration: 'underline wavy var(--text-error)' },
	'.cm-lintRange-warning': { backgroundImage: 'none', textDecoration: 'underline wavy var(--text-warning)' },
});

export function createDiagramEditor(parent: HTMLElement, options: {
	kind: DiagramKind;
	text: string;
	onChange(text: string): void;
	getDiagnostics(): DiagramDiagnostic[];
}): DiagramEditor {
	const language = new Compartment();

	const lint = linter((view) => {
		const out: CmDiagnostic[] = [];
		const doc = view.state.doc;
		for (const d of options.getDiagnostics()) {
			const lineNumber = Math.min(Math.max(1, d.line), doc.lines);
			const line = doc.line(lineNumber);
			const from = Math.min(line.from + Math.max(0, d.column - 1), line.to);
			let to = from;
			if (d.endLine !== undefined) {
				const endNumber = Math.min(Math.max(lineNumber, d.endLine), doc.lines);
				const endLine = doc.line(endNumber);
				to = Math.min(endLine.from + Math.max(0, (d.endColumn ?? 2) - 1), endLine.to);
			}
			if (to <= from) to = Math.min(from + 1, line.to);
			out.push({ from, to, severity: d.severity, message: d.message });
		}
		return out;
	}, { delay: 250 });

	function extensions(kind: DiagramKind) {
		return [
			lineNumbers(), highlightActiveLine(), highlightSpecialChars(), drawSelection(), dropCursor(),
			history(), indentOnInput(), bracketMatching(), closeBrackets(), highlightSelectionMatches(),
			EditorView.lineWrapping,
			keymap.of([...closeBracketsKeymap, ...defaultKeymap, ...historyKeymap, ...searchKeymap, indentWithTab]),
			syntaxHighlighting(defaultHighlightStyle, { fallback: true }),
			syntaxHighlighting(highlight),
			language.of(languageFor(kind)),
			lint,
			editorTheme,
			EditorView.contentAttributes.of({ spellcheck: 'false', 'aria-label': 'Diagram source' }),
			EditorView.updateListener.of((update) => {
				if (update.docChanged) options.onChange(update.state.doc.toString());
			}),
		];
	}

	const view = new EditorView({
		parent,
		state: EditorState.create({ doc: options.text, extensions: extensions(options.kind) }),
	});

	return {
		view,
		setKind(kind) {
			view.dispatch({ effects: language.reconfigure(languageFor(kind)) });
		},
		resetDocument(text, kind) {
			view.setState(EditorState.create({ doc: text, extensions: extensions(kind) }));
		},
		refreshDiagnostics() {
			forceLinting(view);
		},
		reveal(line, column) {
			const doc = view.state.doc;
			const lineNumber = Math.min(Math.max(1, line), doc.lines);
			const lineObj = doc.line(lineNumber);
			const pos = Math.min(lineObj.from + Math.max(0, column - 1), lineObj.to);
			view.dispatch({ selection: { anchor: pos }, effects: EditorView.scrollIntoView(pos, { y: 'center' }) });
			view.focus();
		},
		destroy() {
			view.destroy();
		},
	};
}
