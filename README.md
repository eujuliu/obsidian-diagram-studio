# Diagram Studio (Obsidian plugin)

Edit and preview **DBML** and **PlantUML** diagrams inside Obsidian.

- Editor (CodeMirror 6) on the left, live diagram on the right; on mobile a toolbar
  button switches between full-screen editor and viewer.
- Auto-save (debounced, configurable) + Save now / Export SVG / Export PNG buttons.
- Diagnostics panel above the editor: collapse, expand, or maximize over the editor.
  Click a diagnostic to jump to the line. DBML diagnostics come from @xdbml/parse;
  PlantUML errors come from the server's error headers.
- Viewer: zoom in/out buttons, zoom %, fit, 100%; drag to pan, wheel to zoom,
  pinch/drag gestures on touch, double-click to fit.
- DBML renders offline via @xdbml/render (xDBML is a strict superset of DBML, so
  plain DBML files work as-is). PlantUML renders through the official PlantUML
  server protocol; set your own server in Settings for privacy.
- Right-click (long-press on mobile) a folder -> "New DBML diagram" / "New PlantUML diagram".
- Registered extensions: .dbml, .xdbml, .puml, .plantuml.

## Development (per https://docs.obsidian.md/Plugins/Getting+started/Build+a+plugin)

Use Node.js 22+. Never develop against your main vault - create a test vault.

    cd path/to/vault/.obsidian/plugins
    git clone <your-repo-url> diagram-studio
    cd diagram-studio
    npm install
    npm run dev

Then in Obsidian: Settings -> Community plugins -> enable "Diagram Studio".
Reload the plugin after changes (or install the Hot-Reload plugin).
Production build: `npm run build` (type-checks, then bundles/minifies main.js).

## Git workflow

    git init && git add . && git commit -m "feat: initial Diagram Studio plugin"
    npm version patch|minor|major   # bumps manifest.json + versions.json automatically

Releases: run `npm run build` and attach main.js, manifest.json and styles.css
to a GitHub release tagged with the manifest version.

## Architecture

    domain/          pure models + ports (no framework imports)
    application/     DiagramController: state, debounced render/save, export use-cases
    infrastructure/  @xdbml renderer, PlantUML server client + encoding, CM6 editor,
                     vault export sink, theme probe, SVG->PNG rasterizer
    presentation/    TextFileView bridge, settings tab, React UI (panes, panels, pan/zoom)
