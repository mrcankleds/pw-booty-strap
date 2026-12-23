# tools/lint

ESLint, its plugins and its configuration live in this separate workspace because
typescript-eslint does not support TypeScript 7 yet. This workspace has its own TypeScript 6
copy, which is used only by the type-aware lint rules. The rest of the repository uses
TypeScript 7.

Run lint from the repository root with `bun run lint`. Once typescript-eslint supports
TypeScript 7, move `eslint.config.mjs` and these dependencies to the root and delete this folder.
