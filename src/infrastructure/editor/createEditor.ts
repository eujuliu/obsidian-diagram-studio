import { Compartment, EditorState, type Range } from "@codemirror/state";
import {
  Decoration,
  drawSelection,
  dropCursor,
  EditorView,
  highlightActiveLine,
  highlightSpecialChars,
  keymap,
  lineNumbers,
  ViewPlugin,
  type DecorationSet,
  type ViewUpdate,
} from "@codemirror/view";
import {
  defaultKeymap,
  history,
  historyKeymap,
  indentWithTab,
} from "@codemirror/commands";
import {
  bracketMatching,
  indentOnInput,
  syntaxTree,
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
import type { Tree } from "@lezer/common";
import type { DiagramDiagnostic, DiagramKind } from "../../domain/model";
import { completionFor, languageFor } from "./languages";

export interface DiagramEditor {
  view: EditorView;
  setKind(kind: DiagramKind): void;
  resetDocument(text: string, kind: DiagramKind): void;
  refreshDiagnostics(): void;
  reveal(line: number, column: number): void;
  scrollCursorIntoView(align?: "center" | "nearest"): void;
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

const PALETTE: Record<"dark" | "light", Palette> = {
  dark: {
    bg: "#1e1e1e",
    bgAlt: "#252526",
    fg: "#d4d4d4",
    keyword: "#c586c0",
    type: "#4ec9b0",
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
    bracketMatch: "rgba(78,201,176,0.12)",
    bracketBorder: "#4ec9b0",
    caret: "#d4d4d4",
    border: "#454545",
    error: "#f14c4c",
    warning: "#cca700",
    accent: "#569cd6",
  },
  light: {
    bg: "#fffffe",
    bgAlt: "#f3f3f3",
    fg: "#1f1f1f",
    keyword: "#af00db",
    type: "#267f99",
    string: "#a31515",
    number: "#098658",
    constant: "#0000ff",
    comment: "#008000",
    operator: "#1f1f1f",
    tag: "#0000ff",
    meta: "#af00db",
    gutter: "#237893",
    gutterActive: "#0b216f",
    activeLine: "#f5f5f5",
    selection: "#add6ff",
    selectionMatch: "#e7f3ff",
    bracketMatch: "#e7f3ff",
    bracketBorder: "#267f99",
    caret: "#1f1f1f",
    border: "#e7e7e7",
    error: "#e51400",
    warning: "#bf8803",
    accent: "#0000ff",
  },
};

const isDark = (): boolean => document.body.classList.contains("theme-dark");

interface TokenStyle {
  color?: string;
  fontStyle?: "italic";
  fontWeight?: "600";
}

function tokenStyles(p: Palette): Record<string, TokenStyle> {
  return {
    keyword: { color: p.keyword },
    typeName: { color: p.type },
    className: { color: p.type },
    string: { color: p.string },
    comment: { color: p.comment, fontStyle: "italic" },
    number: { color: p.number },
    atom: { color: p.constant },
    constant: { color: p.constant },
    operator: { color: p.operator },
    meta: { color: p.meta },
    tagName: { color: p.tag },
    strong: { fontWeight: "600" },
    propertyName: { color: p.constant },
    variableName: { color: p.constant },
  };
}

function tokenHighlighter(p: Palette) {
  const styles = tokenStyles(p);
  const marks = new Map<string, Decoration>();

  const markFor = (name: string, style: TokenStyle): Decoration => {
    let mark = marks.get(name);
    if (!mark) {
      const css = [
        style.color ? `color: ${style.color}` : "",
        style.fontStyle ? `font-style: ${style.fontStyle}` : "",
        style.fontWeight ? `font-weight: ${style.fontWeight}` : "",
      ]
        .filter(Boolean)
        .join("; ");
      mark = Decoration.mark({ attributes: { style: css } });
      marks.set(name, mark);
    }
    return mark;
  };

  const build = (view: EditorView, tree: Tree): DecorationSet => {
    const ranges: Range<Decoration>[] = [];
    for (const visible of view.visibleRanges) {
      tree.iterate({
        from: visible.from,
        to: visible.to,
        enter: (node) => {
          const style = styles[node.name];
          if (!style) return;
          const from = Math.max(node.from, visible.from);
          const to = Math.min(node.to, visible.to);
          if (to > from) ranges.push(markFor(node.name, style).range(from, to));
        },
      });
    }
    return Decoration.set(ranges, true);
  };

  return ViewPlugin.fromClass(
    class {
      decorations: DecorationSet;
      tree: Tree;
      constructor(view: EditorView) {
        this.tree = syntaxTree(view.state);
        this.decorations = build(view, this.tree);
      }
      update(update: ViewUpdate) {
        const tree = syntaxTree(update.state);
        if (tree !== this.tree || update.viewportChanged || update.docChanged) {
          this.tree = tree;
          this.decorations = build(update.view, tree);
        }
      }
    },
    { decorations: (value) => value.decorations },
  );
}

function buildSurface(p: Palette, dark: boolean) {
  return EditorView.theme(
    {
      "&": {
        height: "100%",
        backgroundColor: p.bg,
        color: p.fg,
        fontSize: "var(--font-ui-medium)",
      },
      ".cm-scroller": {
        fontFamily: "var(--font-monospace)",
        lineHeight: "1.6",
      },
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
        {
          backgroundColor: `${p.selection} !important`,
          color: `${p.fg} !important`,
        },
      ".cm-selectionMatch": { backgroundColor: p.selectionMatch },
      ".cm-matchingBracket": {
        backgroundColor: p.bracketMatch,
        outline: `1px solid ${p.bracketBorder}`,
      },
      ".cm-nonmatchingBracket": { color: p.error },
      ".cm-searchMatch": { backgroundColor: p.selectionMatch },
      ".cm-searchMatch.cm-searchMatch-selected": {
        backgroundColor: p.selection,
      },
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
    },
    { dark },
  );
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

  const lookExt = (_kind: DiagramKind) => {
    const dark = isDark();
    const p = PALETTE[dark ? "dark" : "light"];
    return [buildSurface(p, dark), tokenHighlighter(p)];
  };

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
      EditorView.contentAttributes.of({ spellcheck: "false" }),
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
    scrollCursorIntoView(align = "center") {
      if (align === "center") {
        const lineHeight =
          Number.parseFloat(getComputedStyle(view.contentDOM).lineHeight) || 24;
        // Keep enough scrollable space after the last source line to center it
        // above Obsidian's floating mobile toolbar.
        const bottomSpace = Math.ceil(
          view.scrollDOM.clientHeight / 2 + lineHeight * 2,
        );
        view.contentDOM.style.paddingBottom = `${bottomSpace}px`;
      }

      view.requestMeasure({
        read: () => null,
        write: () => {
          // Measure after the resized scroller has laid out, then scroll in the
          // following frame so the cursor uses the final viewport dimensions.
          requestAnimationFrame(() => {
            if (!view.dom.isConnected) return;
            view.dispatch({
              effects: EditorView.scrollIntoView(
                view.state.selection.main.head,
                { y: align },
              ),
            });
          });
        },
      });
    },
    destroy() {
      view.destroy();
    },
  };
}
