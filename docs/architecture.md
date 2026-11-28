# Architecture & layering

- Clean architecture; dependencies point inward only:
  - `domain/` pure types + ports; no framework imports.
  - `application/` `DiagramController` (state, debounced render/save, export use-cases); no Obsidian/DOM imports.
  - `infrastructure/` adapters: xDBML renderer, PlantUML server client + encoding, CM6 editor, vault export sink, theme probe, SVG→PNG rasterizer.
  - `presentation/` `TextFileView` bridge, settings tab, React UI.
- Ports live in `domain/ports.ts` (`DiagramRenderer`, `ExportSink`, `PngRasterizer`); adapters implement them and are wired in `DiagramView`.
- `DiagramController` is the single source of truth; React subscribes via `useSyncExternalStore`.
- Render pipeline uses a monotonic `renderSeq` to drop stale async results; `epoch` bumps on file switch to reset editor history + view fit.
- Keep-last-good-render: on syntax/infra error, retain the previous image and surface diagnostics instead of blanking.
- Empty source clears the image and diagnostics.
- File map: see the tree in the repo README; keep new code in the matching layer.
