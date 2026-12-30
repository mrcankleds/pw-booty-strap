# Linting

Find mistakes in your tests before you run them, such as a missing `await`.
[Back to the index](README.md).

**On this page:** [Purpose of Linting](#purpose-of-linting) · [Adding It](#adding-it) ·
[The Checks](#the-checks) · [Your Own Linter](#your-own-linter) ·
[TypeScript 7](#typescript-7) · [Changing the Config](#changing-the-config)

## Purpose of Linting

This test looks fine, and TypeScript accepts it. But nothing waits for the check, so the test can pass
while the page is broken:

```ts
test('shows the basket', async ({ page }) => {
    await page.goto('/basket');
    expect(page.getByRole('heading', { name: 'Basket' })).toBeVisible(); // no await
});
```

[ESLint](https://eslint.org) reads your code and points at that line. It is optional: no other part of
this package needs it.

## Adding It

For a new project:

```sh
npx pw-booty-strap my-tests --lint
```

For a project you have:

```sh
npx pw-booty-strap add lint
```

Both write `eslint.config.mjs`. In a project you have, `add` prints the install command and the script to
add, and changes no file of yours. Then run it:

```sh
npm run lint
```

You can name it with the layers, as in `--pom --lint` or `add pom lint`. It does not need them: `add lint`
works in any Playwright Test project.

## The Checks

- The recommended rules of [`typescript-eslint`](https://typescript-eslint.io/rules) and
  [`eslint-plugin-playwright`](https://github.com/mskelton/eslint-plugin-playwright#rules), such as a
  forgotten `test.only`
- A missing `await`. With a `tsconfig.json` it is found by type, so on your own functions too. Without
  one, or in a JavaScript project, it is found by the names of Playwright's methods. One of them is
  `clear`, so there it also reports the `clear()` of a `Map`

It checks your tests folder and leaves generated files out. It has no rules about names or layout, so it
cannot argue with a formatter, and it does not add one.

## Your Own Linter

`add lint` looks in your project and in the folders above it, up to the root of the Git repository. It
never adds a second linter:

| It finds                                                | What it does                                                    |
| ------------------------------------------------------- | --------------------------------------------------------------- |
| `eslint.config.js`, or another ending                   | Prints the Playwright rules to add to it                        |
| `.eslintrc.json` and the like, or `eslintConfig`        | Says how to convert it, because ESLint 10 no longer reads those |
| A config of Biome or Oxlint                             | Names the rule of theirs that finds a missing `await`           |
| Only a formatter: Prettier, or Biome without its linter | Writes the ESLint config, and leaves the formatter alone        |

## TypeScript 7

`typescript-eslint` does not work with TypeScript 7 yet. So that you can keep version 7, both are
installed: `typescript` is version 6, for ESLint, and `typescript7` is version 7, for your project.

```json
"scripts": {
    "typecheck": "node node_modules/typescript7/bin/tsc --noEmit"
},
"devDependencies": {
    "typescript": "^6.0.3",
    "typescript7": "npm:typescript@^7.1.2"
}
```

A new project has this already. The script names the file because both packages have a `tsc` command, and
which one `npx tsc` runs depends on your package manager.

In a project that lists TypeScript 7, the command that `add lint` prints makes this change to
`devDependencies`. `add lint --install` stops instead, because it changes no version that you chose.

## Changing the Config

`eslint.config.mjs` is yours to edit.
- **More folders.** If you keep page objects outside your tests folder, add a pattern to `files`, such as
  `'pages/**/*.ts'`. In a project you had already, add the folder to the script too
- **`was not found by the project service`.** ESLint reads types through your `tsconfig.json`, so its
  `include` has to cover the files that ESLint checks
- **On a build server.** Run `npm run lint` before the tests. To fail on warnings too, add
  `--max-warnings 0` to the script
