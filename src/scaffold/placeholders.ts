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
    /**
     * The imports of `playwright.config.ts`: with `--api` or `--pom`, `defineConfig` and `withTag` from
     * this package and the project's `TAGS`, otherwise Playwright's own `defineConfig`.
     */
    readonly configImports: string;
    /** The `api` setting with `--api` and the `ui` setting with `--pom`, which `add` prints too. */
    readonly settings: string;
    /** The types that `page-data.ts` imports, which differ with `--api`. */
    readonly pageDataImports: string;
    /** The list reporter with `--api` or `--auth`, which send credentials, otherwise the HTML one. */
    readonly reporter: string;
    /** The `baseURL` setting: the address from `--url`, or an example in a comment. */
    readonly siteAddress: string;
    /**
     * No trace with `--api` or `--auth`, otherwise one on the first retry. Then `lighthouseOptions`,
     * with `--pom` and Chromium.
     */
    readonly trace: string;
    /** The chosen browsers, separated by spaces. */
    readonly browsers: string;
    /**
     * What the layers add to `devDependencies`: this package with any layer, axe with `--pom`,
     * Lighthouse with `--pom` and Chromium, and Zod and the generators with `--api`.
     */
    readonly extraDevDependencies: string;
    /** `api:generate` with `--api`, `ui:generate` with `--pom`, and `generate` with both. */
    readonly extraScripts: string;
    /** One project for each browser, and with `--api` or `--pom` also those chosen by tag. */
    readonly projects: string;
}
