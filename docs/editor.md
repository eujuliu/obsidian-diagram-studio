# CodeMirror 6 editor

- CM6 + `@lezer/*` are Obsidian-provided externals; never bundle them.
- Languages are `StreamLanguage.define(...)`; a `tokenTable` mapping returned token names to `tags` is REQUIRED for highlighting.
- Syntax colors: `HighlightStyle.define` with CONCRETE hex (see `PALETTES`), selected per diagram kind and per dark/light theme.
  - Do NOT route syntax colors through CSS variables — they can fail to resolve and collapse everything to one color.
- Use `Compartment`s for `language`, `complete` (autocomplete), and `look` (surface theme + highlight); reconfigure on kind change.
- Theme sync: `MutationObserver` on `body` class (`theme-dark`) reconfigures `look` live.
- Autocomplete: `autocompletion({ override: [completionFor(kind)], activateOnTyping: true })`; sources offer keywords, block snippets, and names declared in the file; match case-insensitively.
- Diagnostics: `linter(...)` + `forceLinting(view)`; underline the WHOLE offending word with a wavy undercurl (`textDecoration: underline wavy <color>`), red=error, yellow=warning.
- DBML palette ≈ dbdiagram.io; PlantUML palette ≈ PlantUML editor (pink keywords/tags, gold strings).
