# Diagram rendering

- DBML (offline):
  - Render with `@xdbml/render` `renderToSVG(source, { theme })`; pick `darkTheme`/`defaultTheme` from the active theme.
  - Diagnostics from `@xdbml/parse`: `parse` throws `ParseError`/`LexError` (position); `resolveNames(doc).diagnostics` for unresolved refs/duplicates (span start/end).
  - xDBML is a superset of DBML; plain DBML parses without a version header.
- PlantUML (server protocol; the Java lib cannot run in Obsidian):
  - Encode: UTF-8 → raw DEFLATE (`CompressionStream('deflate-raw')`) → PlantUML base64 alphabet; fallback `~h` + hex when CompressionStream is unavailable.
  - Fetch via Obsidian `requestUrl({ url, throw: false })` (bypasses CORS, works on mobile).
  - Syntax errors: HTTP 400 + `X-PlantUML-Diagram-Error` / `-Error-Line` headers → located diagnostic.
  - Formats: `/svg/` (sanitize + size from width/height/viewBox) or `/png/` (size from IHDR bytes 16/20).
- Shared:
  - `sanitizeSvg` strips scripts / on* attrs / javascript: URLs.
  - Export PNG from SVG via canvas rasterizer (2x); export saves next to the source file via `ExportSink`.
  - Keep-last-good-render on error; empty source clears image.
