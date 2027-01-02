# The Starter Project (`src/scaffold`)

This folder writes the files of a new project, and adds a layer to an existing one with `add`. The
files themselves are in [`templates/`](../../templates), so edit those to change what a project gets.
Do not confuse them with [`examples/`](../../examples/README.md), a finished project to read and copy
from, which is not in the package.

`add ci` has no template: its workflow depends on the project so much that
[`ci/workflow.ts`](ci/workflow.ts) puts it together. The pinned actions are there too. After changing them,
update the copy in [`docs/ci-and-debugging.md`](../../docs/ci-and-debugging.md), which a test compares.

## Editing the Templates

| Folder in `templates/`  | Added                                                                     |
| ----------------------- | ------------------------------------------------------------------------- |
| `base/`                 | Always                                                                    |
| `pom/`, `api/`, `auth/` | By the flag of the same name: an optional layer                           |
| `api-example/`          | With `--api` in a new project, but not by `add api`                       |
| `tags/`                 | With `--pom` or `--api`, whose config projects use the tags               |
| `yarn/`                 | With `--package-manager yarn`, through `MANAGER_LAYERS`                   |
| `ai/`                   | With `--ai`, once for each folder that the chosen assistants read         |
| `lint/`                 | With `--lint`. It is no optional layer, because it only checks the others |
- A layer only adds files. Rendering fails if two layers hold the same path
- Files are copied as they are, except for `{{placeholders}}`. [`placeholders.ts`](placeholders.ts)
  lists them and says what each one becomes
- `_gitignore` is written as `.gitignore`, because npm drops `.gitignore` files when publishing, and
  `_yarnrc.yml` as `.yarnrc.yml`, so that Yarn does not read the template as its own config
- The root `package.json` supplies the version ranges of this package, Playwright, axe, Lighthouse,
  Zod and `@hey-api/*`. [`lint/lint-settings.ts`](lint/lint-settings.ts) supplies those of
  TypeScript and ESLint, and `templates/base/package.json` that of the Node types
- Templates use Playwright's own 2-space style. Biome and Knip skip them, and ESLint checks only
  their example specs, with the Playwright rules

After changing a template, run `bun run e2e`.

## Adding a Flag and Its Layer

Work through these in order, using `--api` as the fullest existing example.
1. Create `templates/<flag>/`. Describe a new placeholder in [`placeholders.ts`](placeholders.ts).
2. In [`options.ts`](options.ts), add a boolean of the same name, with TSDoc, to both `IRawOptions` and
   `IScaffoldOptions`, and set its default in `resolveOptions`. The existing layers are `false`.
3. In [`src/cli.ts`](../cli.ts), describe the flag in the `HELP` text, including the `add` usage line,
   declare it in `OPTIONS` and forward it to `resolveOptions`. If the new project needs an extra
   command, add it to `installCommands`.
4. In [`templates.ts`](templates.ts), list it in `OPTIONAL_LAYERS`. Every project depends on
   `pw-booty-strap` for its config and environment settings.
5. Decide its placeholders in `placeholderValues` in the same file. Dependencies go in
   `extraDevDependencies`, using the root peer ranges, and scripts in `generateScripts`. A layer that
   sends credentials must join `sendsCredentials`, so that the project gets the list reporter.
6. A listed layer also works with `add <flag>`, alone or with others. In `planAddition` in
   [`add/add.ts`](add/add.ts), check what it plans: only the scripts of `generateScripts` are passed on, and
   every layer except `pom` asks for the auth folder to be ignored.
   [`add/checklist.ts`](add/checklist.ts) turns the plan into the steps that the user reads.
7. Extend the tests: defaults in `options.test.ts`, files, dependencies and reporter in
   `templates.test.ts`, `add` in `add/add.test.ts`, and the flag list in `src/cli.test.ts`. In
   `tests/generated-project.ts`, add a project with the flag alone and add the flag to the combined
   project. Add it to the combined flags in `tests/compatibility.ts` too.
8. Add the flag to the command reference in [`docs/getting-started.md`](../../docs/getting-started.md)
   and, for a feature guide, to the table in the root `README.md`.

Check the layer alone and combined with the others, and that a project without it is unchanged:
`bun test src/cli.test.ts src/scaffold`, then `bun run e2e`.
