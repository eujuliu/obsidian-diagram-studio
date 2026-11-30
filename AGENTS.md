# Diagram Studio — Agent Guide

Obsidian plugin to edit and live-preview DBML and PlantUML diagrams (CodeMirror 6 editor + SVG/PNG viewer) in a clean-architecture TypeScript/React codebase.

## Every task
- Package manager: npm (Node 22+).
- Dev / watch bundle: `npm run dev`
- Typecheck + production build: `npm run build` (runs `tsc -noEmit -skipLibCheck`, then esbuild)
- The bundle is `main.js` at the plugin root; Obsidian caches it, so reload the plugin after building.
- Never bundle `obsidian`, `electron`, `@codemirror/*`, `@lezer/*` — they are esbuild externals provided by Obsidian. React IS bundled, with `process.env.NODE_ENV` defined as `"production"`.
- Develop only in a throwaway test vault, never a real vault.

## Deep dives
- [Architecture & layering](docs/architecture.md)
- [Obsidian plugin contract](docs/obsidian-plugin.md)
- [CodeMirror editor](docs/editor.md)
- [Diagram rendering](docs/rendering.md)
- [UI, layout & styling](docs/ui-ux.md)
- [TypeScript & code conventions](docs/conventions.md)
- [Git & release workflow](docs/git-workflow.md)
- [Model safety and documentation permissions](docs/model-safety.md)
