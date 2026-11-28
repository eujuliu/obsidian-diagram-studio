# Git & release workflow

- `.gitignore`: `node_modules/`, `main.js`, `*.map`, `data.json`, `.DS_Store`.
- Commit style: conventional (`feat:`, `fix:`, `docs:`…).
- Versioning: `npm version patch|minor|major` runs `version-bump.mjs`, updating `manifest.json` and `versions.json`.
- Release: run `npm run build`, attach `main.js`, `manifest.json`, `styles.css` to a GitHub release tagged with the manifest version.
- `main.js` is generated; do not commit it.
