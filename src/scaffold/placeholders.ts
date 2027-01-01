// What a file in `templates/` may leave open, written as `{{name}}`.

/**
 * The value of every `{{placeholder}}` that the templates may use.
 *
 * @remarks
 * This is the list of placeholders. To add one, describe it here, and the compiler then asks for its
 * value in `placeholderValues` in `templates.ts`. A template that uses any other name fails to render.
 */
export interface IPlaceholders {
    /** The project's package name, derived from its directory. */
    readonly name: string;
    /** This package's own `engines.node` range. */
    readonly nodeEngine: string;
    /** The `@playwright/test` range in this package's `peerDependencies`. */
    readonly playwrightRange: string;
    /** What runs an installed command with the chosen package manager, such as `npx`. */
    readonly exec: string;
    /** The project's folder for tests, `tests` by default. */
    readonly testsDir: string;
    /** The `api` setting with `--api` and the `ui` setting with `--pom`, which `add` prints too. */
    readonly settings: string;
    /** The types that `page-data.ts` imports, which differ with `--api`. */
    readonly pageDataImports: string;
    /** The list reporter with `--api` or `--auth`, which send credentials, otherwise the HTML one. */
    readonly reporter: string;
    /** The default site address, as a TypeScript string. */
    readonly baseUrlDefault: string;
    /** The default browser list, as TypeScript array entries. */
    readonly browserDefaults: string;
    /** The example OAuth credential entry for the auth layer. */
    readonly authEnv: string;
    /** No trace with credentials, otherwise one on the first retry. */
    readonly trace: string;
    /** The chosen browsers, separated by spaces. */
    readonly browsers: string;
    /**
     * What the layers add to `devDependencies`: this package with any layer, axe with `--pom`,
     * Lighthouse with `--pom` and Chromium, Zod and the generators with `--api`, and ESLint with
     * `--lint`.
     */
    readonly extraDevDependencies: string;
    /** `lint` with `--lint`, `api:generate` with `--api`, `ui:generate` with `--pom`, and `generate` with both. */
    readonly extraScripts: string;
    /** The entries for TypeScript in `devDependencies`. ESLint needs an older one beside it. */
    readonly typescript: string;
    /** With `--api` and npm, what replaces a dependency that has an advisory. */
    readonly overrides: string;
    /** The command that checks the types. */
    readonly typecheck: string;
    /** The files that ESLint checks. */
    readonly lintFiles: string;
    /** The rules of the ESLint config, and the setting that some of them need. */
    readonly lintRules: string;
    /** The part of the AI skill for people who are learning, or nothing. */
    readonly learning: string;
}
