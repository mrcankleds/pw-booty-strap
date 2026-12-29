# tools/lint

ESLint, its plugins and its configuration live in this separate workspace because
typescript-eslint does not support TypeScript 7 yet (its peer range is `<6.1.0`). This workspace has
its own TypeScript 6 copy, which is used only by the type-aware lint rules. The rest of the
repository uses TypeScript 7. The isolated linker in `bunfig.toml` keeps the two copies apart.

Run lint from the repository root with `bun run lint`, which also runs Prettier, Knip and the checks of
TypeDoc. Once typescript-eslint supports
TypeScript 7, move `eslint.config.mjs` and these dependencies to the root and delete this folder.
