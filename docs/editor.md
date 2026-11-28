# CodeMirror 6 editor

- CM6 + `@lezer/*` are Obsidian-provided externals; never bundle them.
- Languages are `StreamLanguage.define(...)`; the token names returned by the parser become syntax-tree node names.
- Syntax colors: a `ViewPlugin` walks the visible syntax tree and marks token nodes with CONCRETE inline colors (see `tokenHighlighter`/`PALETTE`), with one shared dark palette and one shared light palette for both DBML and PlantUML.
  - Do NOT use `HighlightStyle`/`tokenTable` tags for highlighting: Obsidian bundles an old `@codemirror/language` whose `StreamLanguage` never emits style tags, so the editor silently renders as plain text.
  - Do NOT route syntax colors through CSS variables — they can fail to resolve and collapse everything to one color.
- Selection: `buildSurface` sets the CM `dark` flag and forces the selection background (`!important`); otherwise CM's base light selection (`#d7d4f0`) wins and light text becomes unreadable.
- Use `Compartment`s for `language`, `complete` (autocomplete), and `look` (surface theme + highlight); reconfigure on kind change.
- Theme sync: `MutationObserver` on `body` class (`theme-dark`) reconfigures `look` live.
- Autocomplete: `autocompletion({ override: [completionFor(kind)], activateOnTyping: true })`; sources offer keywords, block snippets, and names declared in the file; match case-insensitively.
- Diagnostics: `linter(...)` + `forceLinting(view)`; underline the WHOLE offending word with a wavy undercurl (`textDecoration: underline wavy <color>`), red=error, yellow=warning.
- DBML palette ≈ dbdiagram.io; PlantUML palette ≈ PlantUML editor (pink keywords/tags, gold strings).
