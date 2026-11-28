# UI, layout & styling

- Wide layout: editor left, viewer right (split via `--dgs-editor-ratio`).
- Compact (<700px pane width): viewer is the main content; editor is an overlay toggled by a toolbar button and the "Toggle editor panel" command.
  - Implemented with CSS container queries on `.dgs-root`, plus an `@supports not (container-type: inline-size)` media-query fallback.
  - No `Platform.isMobile` branching.
- Diagnostics panel above editor: modes `collapsed` / `normal` / `max` (max fills the editor); clicking a diagnostic reveals the line.
- Viewer: zoom in/out buttons + % + fit + 100%; drag to pan; wheel zoom at cursor; pinch/drag on touch; double-click to fit; `ResizeObserver` re-fits when the pane becomes visible.
- Toolbar: kind badge, save status, Save now, Export SVG, Export PNG, editor toggle (compact only).
- Styling:
  - Surrounding chrome uses Obsidian CSS variables (follows theme).
  - Code surface uses per-tool concrete palettes (see editor.md).
  - Class prefix `dgs-`; keep custom CSS minimal.
- Touch: `touch-action: none` on the viewer so pointer gestures handle pan/pinch.
