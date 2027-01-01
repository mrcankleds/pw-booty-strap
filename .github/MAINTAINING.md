# Maintaining

What only the maintainer does. To change the code, read the
[contributor guide](../CONTRIBUTING.md) instead.

## Releasing

A published version can never be published again, so every release needs a new one. Before 1.0, use
`patch` for fixes and `minor` for anything that can break a project (see
[Before 1.0](../docs/stability.md#before-10)). A new version of the `@hey-api` packages is always a
`minor`: they are pinned exactly, so npm would refuse the update in every project with an API layer.
The documentation site shows the version in `package.json`.
1. Run the checks on a Mac. No CI job does, because GitHub is often short of Macs and then cancels the
   job.
2. Run `npm version minor --no-git-tag-version` (or `patch` or `major`), and give the version a section
   with its date in `CHANGELOG.md`. A unit test fails without the section.
3. Get that onto `main` and wait until CI has passed there. Then tag that commit, for example with
   `git tag v0.2.0 && git push origin v0.2.0`.
4. Wait for the [Release workflow](workflows/release.yml). It checks that the tag matches
   `package.json` and that CI passed on `main` for that commit. It then packs the package, tests the packed file, stages that
   same file on npm and drafts a GitHub release from the matching changelog section.
5. Approve the staged version on [npmjs.com](https://www.npmjs.com) with two-factor authentication.
   Review and publish the GitHub release draft once the npm version is available.
6. Install the new version from npm in an empty folder and run the
   [quick start](../README.md#quick-start).

The workflow publishes through npm's trusted publishing, so no npm token is stored in GitHub.

**A bad release:** publish a fixed patch version, then mark the bad one with
`npm deprecate pw-booty-strap@<version> "<what is wrong, and which version to use>"`. Do not
unpublish it: that breaks projects that already use it, and its number can never be used again.

## Updating What the Package Builds On

- **A new version of Playwright, axe, Lighthouse or Zod.** Dependabot raises only `devDependencies`.
  Raise the range in `peerDependencies` only to drop old versions, then update the table in
  [Supported Versions](../docs/stability.md#supported-versions): `src/docs/supported-versions.test.ts`
  compares them
- **A new `@hey-api` prerelease.** Move both packages together, to the same version in
  `devDependencies` and `peerDependencies`, and in that table. Read the notes on `js-yaml` in
  [`dependabot.yml`](dependabot.yml) first. Then check whether each workaround in
  `src/api/generate/analyse/normalise/patches/hey-api-patches.ts` is still needed, and run `bun run verify` and
  `bun run compat`. A unit test fails when `FIXED_JS_YAML` in `src/scaffold/templates.ts` is no longer needed
- **A new lowest Node.** Change `engines.node` in `package.json` and `src/lib/process/node-version.ts`, then
  correct the pages that `src/docs/supported-versions.test.ts` lists
- **TypeScript 7 support in typescript-eslint or TypeDoc.** Until then each has a workspace with a
  TypeScript 6 of its own: see [`tools/lint`](../tools/lint/README.md) and
  [`tools/docs`](../tools/docs/README.md#notes) for how to remove them
- **`overrides` in `package.json`** replaces six packages that Docusaurus installs in versions with
  known vulnerabilities. It changes only this repository, never a project that installs the package.
  Remove an entry once `bun audit` stays clear of that package without it
