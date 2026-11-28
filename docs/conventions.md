# TypeScript & code conventions

- Strict TS, including `noUncheckedIndexedAccess` (guard all index/regex-group access with `?? fallback`), `noImplicitReturns`, `isolatedModules` (use `import type` for types).
- Respect the layering import rule (see architecture.md); domain/application must not import Obsidian or DOM.
- Naming: CSS classes `dgs-*`; view type constant `VIEW_TYPE_DIAGRAM`; ports in `domain/ports.ts`.
- Keep CM6/lezer/obsidian external; add no new runtime dependency without a concrete need.
- Prefer small pure adapters behind ports; wire them in `DiagramView`.
- Docs authoring (this folder): bullet points only, no tables; progressive disclosure (root minimal, details linked); write for LLM consumers.
