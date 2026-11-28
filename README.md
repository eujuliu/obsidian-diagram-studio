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

# Images

![DBML Example](https://github.com/eujuliu/obsidian-diagram-studio/blob/main/images/screenshot%201.png)
![PUML Example](https://github.com/eujuliu/obsidian-diagram-studio/blob/main/images/screenshot%202.png)
