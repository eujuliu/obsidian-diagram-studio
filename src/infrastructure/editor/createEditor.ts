import { Compartment, EditorState } from "@codemirror/state";
import {
  EditorView,
  drawSelection,
  dropCursor,
  highlightActiveLine,
  highlightSpecialChars,
  keymap,
  lineNumbers,
} from "@codemirror/view";
import {
  defaultKeymap,
  history,
  historyKeymap,
  indentWithTab,
} from "@codemirror/commands";
import {
  bracketMatching,
  defaultHighlightStyle,
  HighlightStyle,
  indentOnInput,
  syntaxHighlighting,
} from "@codemirror/language";
import {
  autocompletion,
  closeBrackets,
  closeBracketsKeymap,
} from "@codemirror/autocomplete";
import { highlightSelectionMatches, searchKeymap } from "@codemirror/search";
import {
  forceLinting,
  linter,
  type Diagnostic as CmDiagnostic,
} from "@codemirror/lint";
import { tags } from "@lezer/highlight";
import type { DiagramDiagnostic, DiagramKind } from "../../domain/model";
import { completionFor, languageFor } from "./languages";

export interface DiagramEditor {
  view: EditorView;
  setKind(kind: DiagramKind): void;
  resetDocument(text: string, kind: DiagramKind): void;
  refreshDiagnostics(): void;
  reveal(line: number, column: number): void;
  destroy(): void;
}

// Colors resolve from --dgs-ed-* variables, which styles.css sets per diagram kind
// (DBML = dbdiagram.io look, PlantUML = PlantUML-editor look) and per theme.
const highlight = HighlightStyle.define([
  { tag: tags.keyword, color: "var(--dgs-ed-keyword)" },
  { tag: [tags.typeName, tags.className], color: "var(--dgs-ed-type)" },
  { tag: tags.string, color: "var(--dgs-ed-string)" },
  { tag: tags.comment, color: "var(--dgs-ed-comment)", fontStyle: "italic" },
  { tag: tags.number, color: "var(--dgs-ed-number)" },
  { tag: tags.atom, color: "var(--dgs-ed-constant)" },
  { tag: tags.operator, color: "var(--dgs-ed-operator)" },
  { tag: tags.meta, color: "var(--dgs-ed-meta)" },
  { tag: tags.tagName, color: "var(--dgs-ed-tag)" },
  { tag: tags.strong, fontWeight: "bold" },
  {
    tag: [tags.propertyName, tags.variableName],
    color: "var(--dgs-ed-constant)",
  },
]);

const editorTheme = EditorView.theme({
  "&": {
    height: "100%",
    backgroundColor: "var(--dgs-ed-bg)",
    color: "var(--dgs-ed-fg)",
    fontSize: "var(--font-ui-medium)",
  },
  ".cm-scroller": { fontFamily: "var(--font-monospace)", lineHeight: "1.6" },
  ".cm-content": { caretColor: "var(--dgs-ed-caret)", padding: "8px 0" },
  ".cm-cursor, .cm-dropCursor": { borderLeftColor: "var(--dgs-ed-caret)" },
  ".cm-gutters": {
    backgroundColor: "var(--dgs-ed-bg)",
    color: "var(--dgs-ed-gutter)",
    border: "none",
  },
  ".cm-activeLine": { backgroundColor: "var(--dgs-ed-active-line)" },
  ".cm-activeLineGutter": {
    backgroundColor: "transparent",
    color: "var(--dgs-ed-gutter-active)",
  },
  "&.cm-focused": { outline: "none" },
  "&.cm-focused .cm-selectionBackground, .cm-selectionBackground, .cm-content ::selection":
    { backgroundColor: "var(--dgs-ed-selection)" },
  ".cm-selectionMatch": { backgroundColor: "var(--dgs-ed-selection-match)" },
  ".cm-matchingBracket": {
    backgroundColor: "var(--dgs-ed-bracket-match)",
    outline: "1px solid var(--dgs-ed-bracket-border)",
  },
  ".cm-nonmatchingBracket": { color: "var(--dgs-ed-error)" },
  ".cm-searchMatch": { backgroundColor: "var(--dgs-ed-selection-match)" },
  ".cm-searchMatch.cm-searchMatch-selected": {
    backgroundColor: "var(--dgs-ed-selection)",
  },
  ".cm-panels": {
    backgroundColor: "var(--dgs-ed-bg-alt)",
    color: "var(--dgs-ed-fg)",
  },
  ".cm-tooltip": {
    backgroundColor: "var(--dgs-ed-bg-alt)",
    color: "var(--dgs-ed-fg)",
    border: "1px solid var(--dgs-ed-border)",
  },
  // Autocomplete popup (image 3)
  ".cm-tooltip.cm-tooltip-autocomplete": {
    backgroundColor: "var(--dgs-ed-bg-alt)",
    border: "1px solid var(--dgs-ed-border)",
  },
  ".cm-tooltip-autocomplete ul": { fontFamily: "var(--font-monospace)" },
  ".cm-tooltip-autocomplete ul li": { padding: "2px 8px" },
  ".cm-tooltip-autocomplete ul li[aria-selected]": {
    backgroundColor: "var(--dgs-ed-selection)",
    color: "var(--dgs-ed-fg)",
  },
  ".cm-completionIcon": { opacity: 0.7 },
  ".cm-completionMatchedText": {
    textDecoration: "none",
    color: "var(--dgs-ed-accent)",
  },
  ".cm-completionDetail": {
    color: "var(--dgs-ed-gutter)",
    fontStyle: "italic",
    marginLeft: "8px",
  },
  // Error / warning undercurl (image 3)
  ".cm-lintRange-error": {
    backgroundImage: "none",
    textDecoration: "underline wavy var(--dgs-ed-error)",
    textDecorationThickness: "1px",
    textUnderlineOffset: "3px",
    textDecorationSkipInk: "none",
  },
  ".cm-lintRange-warning": {
    backgroundImage: "none",
    textDecoration: "underline wavy var(--dgs-ed-warning)",
    textDecorationThickness: "1px",
    textUnderlineOffset: "3px",
    textDecorationSkipInk: "none",
  },
});

export function createDiagramEditor(
  parent: HTMLElement,
  options: {
    kind: DiagramKind;
    text: string;
    onChange(text: string): void;
    getDiagnostics(): DiagramDiagnostic[];
  },
): DiagramEditor {
  const language = new Compartment();
  const complete = new Compartment();

  const lint = linter(
    (view) => {
      const out: CmDiagnostic[] = [];
      const doc = view.state.doc;
      for (const d of options.getDiagnostics()) {
        const lineNumber = Math.min(Math.max(1, d.line), doc.lines);
        const line = doc.line(lineNumber);
        const from = Math.min(line.from + Math.max(0, d.column - 1), line.to);
        let to = from;
        if (d.endLine !== undefined) {
          const endNumber = Math.min(
            Math.max(lineNumber, d.endLine),
            doc.lines,
          );
          const endLine = doc.line(endNumber);
          to = Math.min(
            endLine.from + Math.max(0, (d.endColumn ?? 2) - 1),
            endLine.to,
          );
        }
        // Underline the whole word at the position when no explicit end is given.
        if (to <= from) {
          const ahead = doc.sliceString(from, Math.min(from + 64, line.to));
          const m = /^[@!A-Za-z_][\w]*/.exec(ahead);
          to = m ? from + m[0].length : Math.min(from + 1, line.to);
        }
        out.push({ from, to, severity: d.severity, message: d.message });
      }
      return out;
    },
    { delay: 250 },
  );

  function completion(kind: DiagramKind) {
    return autocompletion({
      override: [completionFor(kind)],
      activateOnTyping: true,
      maxRenderedOptions: 40,
      icons: true,
    });
  }

  function extensions(kind: DiagramKind) {
    return [
      lineNumbers(),
      highlightActiveLine(),
      highlightSpecialChars(),
      drawSelection(),
      dropCursor(),
      history(),
      indentOnInput(),
      bracketMatching(),
      closeBrackets(),
      highlightSelectionMatches(),
      EditorView.lineWrapping,
      keymap.of([
        ...closeBracketsKeymap,
        ...defaultKeymap,
        ...historyKeymap,
        ...searchKeymap,
        indentWithTab,
      ]),
      syntaxHighlighting(defaultHighlightStyle, { fallback: true }),
      syntaxHighlighting(highlight),
      language.of(languageFor(kind)),
      complete.of(completion(kind)),
      lint,
      editorTheme,
      EditorView.contentAttributes.of({
        spellcheck: "false",
        "aria-label": "Diagram source",
      }),
      EditorView.updateListener.of((update) => {
        if (update.docChanged) options.onChange(update.state.doc.toString());
      }),
    ];
  }

  const view = new EditorView({
    parent,
    state: EditorState.create({
      doc: options.text,
      extensions: extensions(options.kind),
    }),
  });

  return {
    view,
    setKind(kind) {
      view.dispatch({
        effects: [
          language.reconfigure(languageFor(kind)),
          complete.reconfigure(completion(kind)),
        ],
      });
    },
    resetDocument(text, kind) {
      view.setState(
        EditorState.create({ doc: text, extensions: extensions(kind) }),
      );
    },
    refreshDiagnostics() {
      forceLinting(view);
    },
    reveal(line, column) {
      const doc = view.state.doc;
      const lineNumber = Math.min(Math.max(1, line), doc.lines);
      const lineObj = doc.line(lineNumber);
      const pos = Math.min(lineObj.from + Math.max(0, column - 1), lineObj.to);
      view.dispatch({
        selection: { anchor: pos },
        effects: EditorView.scrollIntoView(pos, { y: "center" }),
      });
      view.focus();
    },
    destroy() {
      view.destroy();
    },
  };
}
