import { Compartment, EditorState } from "@codemirror/state";
import {
  EditorView,
  drawSelection,
  dropCursor,
  highlightActiveLine,
  highlightSpecialChars,
  keymap,
  lineNumbers,
  ViewPlugin,
} from "@codemirror/view";
import {
  defaultKeymap,
  history,
  historyKeymap,
  indentWithTab,
} from "@codemirror/commands";
import {
  bracketMatching,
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

interface Palette {
  bg: string;
  bgAlt: string;
  fg: string;
  keyword: string;
  type: string;
  string: string;
  number: string;
  constant: string;
  comment: string;
  operator: string;
  tag: string;
  meta: string;
  gutter: string;
  gutterActive: string;
  activeLine: string;
  selection: string;
  selectionMatch: string;
  bracketMatch: string;
  bracketBorder: string;
  caret: string;
  border: string;
  error: string;
  warning: string;
  accent: string;
}

// Concrete colors (no CSS variables) so highlighting always applies.
const PALETTES: Record<DiagramKind, { dark: Palette; light: Palette }> = {
  dbml: {
    dark: {
      bg: "#1e1e1e",
      bgAlt: "#252526",
      fg: "#d4d4d4",
      keyword: "#569cd6",
      type: "#569cd6",
      string: "#ce9178",
      number: "#b5cea8",
      constant: "#569cd6",
      comment: "#6a9955",
      operator: "#d4d4d4",
      tag: "#569cd6",
      meta: "#c586c0",
      gutter: "#858585",
      gutterActive: "#c6c6c6",
      activeLine: "#2a2d2e",
      selection: "#264f78",
      selectionMatch: "#3a3d41",
      bracketMatch: "rgba(0,100,0,0.1)",
      bracketBorder: "#888888",
      caret: "#aeafad",
      border: "#454545",
      error: "#f14c4c",
      warning: "#cca700",
      accent: "#569cd6",
    },
    light: {
      bg: "#fffffe",
      bgAlt: "#f3f3f3",
      fg: "#000000",
      keyword: "#0000ff",
      type: "#267f99",
      string: "#a31515",
      number: "#098658",
      constant: "#0000ff",
      comment: "#008000",
      operator: "#000000",
      tag: "#0000ff",
      meta: "#af00db",
      gutter: "#237893",
      gutterActive: "#0b216f",
      activeLine: "#f5f5f5",
      selection: "#add6ff",
      selectionMatch: "#e7f3ff",
      bracketMatch: "#e7f3ff",
      bracketBorder: "#c8e1ff",
      caret: "#000000",
      border: "#e7e7e7",
      error: "#e51400",
      warning: "#bf8803",
      accent: "#0000ff",
    },
  },
  plantuml: {
    dark: {
      bg: "#282c34",
      bgAlt: "#21252b",
      fg: "#abb2bf",
      keyword: "#c678dd",
      type: "#e5c07b",
      string: "#e5c07b",
      number: "#d19a66",
      constant: "#d19a66",
      comment: "#5c6370",
      operator: "#abb2bf",
      tag: "#c678dd",
      meta: "#c678dd",
      gutter: "#636d83",
      gutterActive: "#abb2bf",
      activeLine: "#2c313c",
      selection: "#3e4451",
      selectionMatch: "#3e4451",
      bracketMatch: "#3e4451",
      bracketBorder: "#528bff",
      caret: "#528bff",
      border: "#181a1f",
      error: "#e06c75",
      warning: "#e5c07b",
      accent: "#61afef",
    },
    light: {
      bg: "#fafafa",
      bgAlt: "#f0f0f1",
      fg: "#383a42",
      keyword: "#a626a4",
      type: "#986801",
      string: "#986801",
      number: "#986801",
      constant: "#986801",
      comment: "#a0a1a7",
      operator: "#383a42",
      tag: "#a626a4",
      meta: "#a626a4",
      gutter: "#9d9d9f",
      gutterActive: "#383a42",
      activeLine: "#f2f2f2",
      selection: "#e5e5e6",
      selectionMatch: "#e5e5e6",
      bracketMatch: "#e5e5e6",
      bracketBorder: "#4078f2",
      caret: "#4078f2",
      border: "#e0e0e0",
      error: "#e45649",
      warning: "#c18401",
      accent: "#4078f2",
    },
  },
};

const isDark = (): boolean => document.body.classList.contains("theme-dark");

function buildHighlight(p: Palette): HighlightStyle {
  return HighlightStyle.define([
    { tag: tags.keyword, color: p.keyword },
    { tag: [tags.typeName, tags.className], color: p.type },
    { tag: tags.string, color: p.string },
    { tag: tags.comment, color: p.comment, fontStyle: "italic" },
    { tag: tags.number, color: p.number },
    { tag: tags.atom, color: p.constant },
    { tag: tags.operator, color: p.operator },
    { tag: tags.meta, color: p.meta },
    { tag: tags.tagName, color: p.tag },
    { tag: tags.strong, fontWeight: "bold" },
    { tag: [tags.propertyName, tags.variableName], color: p.constant },
  ]);
}

function buildSurface(p: Palette) {
  return EditorView.theme({
    "&": {
      height: "100%",
      backgroundColor: p.bg,
      color: p.fg,
      fontSize: "var(--font-ui-medium)",
    },
    ".cm-scroller": { fontFamily: "var(--font-monospace)", lineHeight: "1.6" },
    ".cm-content": { caretColor: p.caret, padding: "8px 0" },
    ".cm-cursor, .cm-dropCursor": { borderLeftColor: p.caret },
    ".cm-gutters": { backgroundColor: p.bg, color: p.gutter, border: "none" },
    ".cm-activeLine": { backgroundColor: p.activeLine },
    ".cm-activeLineGutter": {
      backgroundColor: "transparent",
      color: p.gutterActive,
    },
    "&.cm-focused": { outline: "none" },
    "&.cm-focused .cm-selectionBackground, .cm-selectionBackground, .cm-content ::selection":
      { backgroundColor: p.selection },
    ".cm-selectionMatch": { backgroundColor: p.selectionMatch },
    ".cm-matchingBracket": {
      backgroundColor: p.bracketMatch,
      outline: `1px solid ${p.bracketBorder}`,
    },
    ".cm-nonmatchingBracket": { color: p.error },
    ".cm-searchMatch": { backgroundColor: p.selectionMatch },
    ".cm-searchMatch.cm-searchMatch-selected": { backgroundColor: p.selection },
    ".cm-panels": { backgroundColor: p.bgAlt, color: p.fg },
    ".cm-tooltip": {
      backgroundColor: p.bgAlt,
      color: p.fg,
      border: `1px solid ${p.border}`,
    },
    ".cm-tooltip.cm-tooltip-autocomplete": {
      backgroundColor: p.bgAlt,
      border: `1px solid ${p.border}`,
    },
    ".cm-tooltip-autocomplete ul": { fontFamily: "var(--font-monospace)" },
    ".cm-tooltip-autocomplete ul li": { padding: "2px 8px" },
    ".cm-tooltip-autocomplete ul li[aria-selected]": {
      backgroundColor: p.selection,
      color: p.fg,
    },
    ".cm-completionIcon": { opacity: 0.7 },
    ".cm-completionMatchedText": { textDecoration: "none", color: p.accent },
    ".cm-completionDetail": {
      color: p.gutter,
      fontStyle: "italic",
      marginLeft: "8px",
    },
    ".cm-lintRange-error": {
      backgroundImage: "none",
      textDecoration: `underline wavy ${p.error}`,
      textDecorationThickness: "1px",
      textUnderlineOffset: "3px",
      textDecorationSkipInk: "none",
    },
    ".cm-lintRange-warning": {
      backgroundImage: "none",
      textDecoration: `underline wavy ${p.warning}`,
      textDecorationThickness: "1px",
      textUnderlineOffset: "3px",
      textDecorationSkipInk: "none",
    },
  });
}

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
  const look = new Compartment();
  const kindRef = { kind: options.kind };

  const lookExt = (kind: DiagramKind) => {
    const p = PALETTES[kind][isDark() ? "dark" : "light"];
    return [buildSurface(p), syntaxHighlighting(buildHighlight(p))];
  };

  // Re-theme live when Obsidian toggles dark/light.
  const themeSync = ViewPlugin.fromClass(
    class {
      observer: MutationObserver;
      constructor(view: EditorView) {
        this.observer = new MutationObserver(() => {
          view.dispatch({ effects: look.reconfigure(lookExt(kindRef.kind)) });
        });
        this.observer.observe(document.body, {
          attributes: true,
          attributeFilter: ["class"],
        });
      }
      destroy() {
        this.observer.disconnect();
      }
    },
  );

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

  const completion = (kind: DiagramKind) =>
    autocompletion({
      override: [completionFor(kind)],
      activateOnTyping: true,
      maxRenderedOptions: 40,
      icons: true,
    });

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
      language.of(languageFor(kind)),
      complete.of(completion(kind)),
      look.of(lookExt(kind)),
      themeSync,
      lint,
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
      kindRef.kind = kind;
      view.dispatch({
        effects: [
          language.reconfigure(languageFor(kind)),
          complete.reconfigure(completion(kind)),
          look.reconfigure(lookExt(kind)),
        ],
      });
    },
    resetDocument(text, kind) {
      kindRef.kind = kind;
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
