# Obsidian plugin contract

- `manifest.json`: `id: diagram-studio`, `isDesktopOnly: false`; bump `version`/`minAppVersion` via the version script (see git-workflow).
- Register the view and extensions in `onload`:
  - `registerView(VIEW_TYPE_DIAGRAM, leaf => new DiagramView(leaf, plugin))`
  - `registerExtensions(['dbml','xdbml','puml','plantuml'], VIEW_TYPE_DIAGRAM)`
- `DiagramView extends TextFileView`:
  - Implement `getViewData()`, `setViewData(data, clear)`, `clear()`.
  - Auto-save = editor-driven: on change schedule a debounced `this.save()`; `TextFileView` also saves on close.
  - Watch `vault.on('modify')` to reload external changes only when disk text differs; debounce mobile sync/write events, use a fresh vault read, and discard stale reads or updates that would overwrite dirty editor contents.
- React: mount with `createRoot(this.contentEl)` in `onOpen`, `root.unmount()` in `onClose`; wrap in `StrictMode`.
- Folder context menu (`file-menu`, incl. mobile long-press): add "New DBML diagram" / "New PlantUML diagram" when target is a `TFolder`.
- Commands: create dbml/plantuml, toggle editor panel, save now, export SVG/PNG (use `checkCallback` gated on active view).
- Settings tab: PlantUML server URL, render format, auto-save delay, render delay; on change persist + refresh views.
- Re-render diagrams on `workspace.on('css-change')` (theme switch).
- Build: esbuild externals for obsidian/electron/CM6/lezer; `jsx: 'automatic'`; define `process.env.NODE_ENV='"production"'` (mobile has no `process`).
- After building, reload the plugin; Obsidian caches `main.js`.
