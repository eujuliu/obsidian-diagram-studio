# Model safety and documentation permissions

- Documentation files are user-owned content. Models may read documentation to understand the project, but must not create, edit, move, or delete files under `docs/` unless the user explicitly authorizes documentation changes in the current request.
- Authorization is limited to the requested documentation scope; permission to change one document does not authorize unrelated documentation edits.
- Do not update documentation just to describe code changes unless the user asks for that update.
