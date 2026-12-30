// `defineConfig`: Playwright's own, plus what `generate-api` and `generate-ui` need to know. The config
// file is loaded by every test worker, so nothing here may import Zod or the API layer's code.

import {
    defineConfig as definePlaywrightConfig,
    type PlaywrightTestConfig,
    type Project,
} from '@playwright/test';
import { basename, dirname, join, resolve } from 'node:path';
import {
    API_SETTINGS_KEY,
    CLEAN_UP_ENV,
    CLEAN_UP_FILE,
    DEFAULT_API_OUTPUT,
    keepRunningSettings,
    PAGE_READING_ENV,
    UI_SETTINGS_KEY,
    type IPageReading,
} from './lib/settings/index.ts';
import { isRecord } from './lib/values/index.ts';
import { TAGS } from './tags.ts';
import { withBrowserProjects } from './browsers/projects.ts';
import type { TBrowser } from './browsers/names.ts';
import type { IBaseFixtureOptions } from './pom/index.ts';
import type { IAccessibilityOptions } from './pom/accessibility/index.ts';
import type { ILighthouseOptions } from './pom/lighthouse/index.ts';
import { withUiOptions } from './ui/settings.ts';
import type { TCleanUpSetting, TFilterMode, TResourceOperation } from './api/types/index.ts';

/**
 * A correction to the CRUD guess for one route.
 *
 * @public
 */
export interface IResourceOverride {
    /** The PascalCase resource name, such as `User`. */
    readonly resource: string;
    /** The CRUD operation that the route performs. */
    readonly operation: TResourceOperation;
}

/**
 * A schema that is downloaded as one of your identities, because its server does not give it to
 * everybody.
 *
 * @public
 */
export interface ISchemaSource {
    /** The http(s) URL of the OpenAPI or Swagger document, or of the GraphQL API. */
    readonly url: string;
    /**
     * The name of the identity that downloads it, from your identities file. It needs a `token`, or a
     * credential named after the API: a browser login cannot be used.
     */
    readonly identity: string;
    /**
     * A header to send the token in by itself, such as `X-API-Key`. By default it goes in
     * `Authorization`, with its type, such as `Bearer`.
     */
    readonly header?: string | undefined;
}

/**
 * Where a schema comes from: a URL, a URL with the identity that may read it, a file, or a list of
 * files.
 *
 * @public
 */
export type TSchemaSetting = string | readonly string[] | ISchemaSource;

/**
 * The statuses that count as a refusal, from 400 to 499. A list replaces the usual statuses, and those
 * that the schema declares.
 *
 * @public
 */
export interface IRefusalStatuses {
    /** For a body that breaks a rule of the schema. Usually `400` or `422`. */
    readonly brokenValues?: readonly number[] | undefined;
    /** For a request without a sign-in. Usually `401` or `403`. */
    readonly noSignIn?: readonly number[] | undefined;
    /** For an identifier that does not exist. Usually `404`, or also `410` for a deleted record. */
    readonly unknownId?: readonly number[] | undefined;
}

/**
 * The kinds of generated API tests that can be left out, by setting them to `false`. The tests that
 * each method works are always written.
 *
 * @public
 */
export interface IApiTestKinds {
    /** A body that breaks a rule of the schema is refused. */
    readonly brokenValues?: boolean | undefined;
    /** A query parameter with the name of a field lists only the records that match. */
    readonly filters?: boolean | undefined;
    /** Values at the limits of the schema are accepted. */
    readonly limits?: boolean | undefined;
    /** A request without a sign-in is refused. */
    readonly noSignIn?: boolean | undefined;
    /** Each identity can do what `permissions` in `test-data.ts` says, and nothing else. */
    readonly permissions?: boolean | undefined;
    /** A request for a record that does not exist is refused. */
    readonly unknownId?: boolean | undefined;
}

/**
 * The settings for one API, as written by the user: defaults may be left out.
 *
 * @public
 */
export interface IApiEntryConfig {
    /**
     * An OpenAPI, Swagger or GraphQL schema: a URL, `{ url, identity }` for a URL that needs a
     * sign-in, a file, or a list of files. For GraphQL, the URL is the address of the API. Defaults to
     * `docs/api-schema/<slug>.*`.
     */
    readonly schema?: TSchemaSetting | undefined;
    /**
     * What kind of schema it is. It is only needed for a GraphQL API whose address does not end in
     * `/graphql`: otherwise the schema itself tells.
     */
    readonly type?: 'graphql' | 'openapi' | undefined;
    /**
     * The absolute http(s) URL that requests go to. Defaults to the schema's first server, or for
     * GraphQL to the URL of the schema, or else to `http://localhost:3000`, with a warning.
     */
    readonly baseUrl?: string | undefined;
    /** Makes POST, PUT and PATCH request bodies required when the schema does not say. Defaults to `true`. */
    readonly requireBodies?: boolean | undefined;
    /**
     * Makes every property of a schema that only responses use required. Schemas that requests use
     * too are left alone, with a warning. Defaults to `false`.
     */
    readonly requireResponseFields?: boolean | undefined;
    /** How `filterBy` finds its matches in this API. Defaults to `apiOptions.filter`. */
    readonly filter?: TFilterMode | undefined;
    /**
     * Whether an `ApiError`'s message shows the response body for this API. Defaults to
     * `apiOptions.includeErrorBody`.
     */
    readonly includeErrorBody?: boolean | undefined;
    /** Set to `false` to leave what tests create in this API alone, although `apiOptions.cleanUp` is on. */
    readonly cleanUp?: false | undefined;
    /**
     * Set to `false` to write no tests for this API, although `apiOptions.generateTests` is on, or
     * to `{ brokenValues: false }` to leave out a kind. A kind that you do not name follows
     * `apiOptions.generateTests`.
     */
    readonly generateTests?: false | IApiTestKinds | undefined;
    /**
     * Whether the generated tests of this API may leave data behind. Defaults to
     * `apiOptions.allowPermanent`.
     */
    readonly allowPermanent?: boolean | undefined;
    /**
     * The statuses that count as a refusal in the generated tests of this API. A kind that you leave
     * out follows `apiOptions.refusals`.
     */
    readonly refusals?: IRefusalStatuses | undefined;
    /** Corrections to the CRUD guess, keyed by route, such as `"POST /users"`. */
    readonly resources?: Readonly<Record<string, IResourceOverride>> | undefined;
}

/**
 * The settings that every API shares. All of them are optional.
 *
 * @public
 */
export interface IApiOptions {
    /** Where generated files go. Defaults to `tests/api`. */
    readonly output?: string | undefined;
    /**
     * The file that exports `IDENTITIES`, made with `defineIdentities`. When it exists, the
     * generated registry passes it to `createApiTest`. Defaults to `tests/auth/identities.ts`. A file
     * that you name here must exist.
     */
    readonly identities?: string | undefined;
    /**
     * How `filterBy` finds its matches: `"auto"` sends the criteria that the API can filter on and
     * checks every match, `"query"` trusts the API's own filtering, and `"local"` sends no
     * criteria. An API, a page or a call can choose another. Defaults to `"auto"`.
     */
    readonly filter?: TFilterMode | undefined;
    /**
     * Whether an `ApiError`'s message shows the response body. Bodies can hold secrets, so it
     * defaults to `false`. An API or a client can choose otherwise.
     */
    readonly includeErrorBody?: boolean | undefined;
    /**
     * Whether what tests create through the APIs is deleted after each test, also when the test fails
     * or the run is interrupted. Give an `identity` to choose who deletes it. Defaults to `false`.
     *
     * @remarks
     * It is recorded in `playwright/.clean-up/` until it is gone, so that the next run, or
     * `pw-booty-strap clean-up`, can delete what a stopped run left behind. An item is only
     * recorded when the schema has a `DELETE` for it.
     */
    readonly cleanUp?: TCleanUpSetting | undefined;
    /**
     * Whether `generate-api` also writes tests for every endpoint: that each method works, that
     * values at the limits of the schema are accepted and broken ones refused, and who may do what. It
     * needs `cleanUp`. Give an object to leave kinds of tests out, such as `{ brokenValues: false }`.
     * Defaults to `false`.
     *
     * @remarks
     * They go to `generated/api/` in your `testDir`, with a folder for each endpoint, and are written
     * again on every run. Your own values for them, and `permissions`, belong in `test-data.ts`, next to the generated client. The tests write to
     * whatever address the config gives, so choose it with care.
     */
    readonly generateTests?: boolean | IApiTestKinds | undefined;
    /**
     * Whether generated tests may make changes that clean-up cannot undo, such as a `POST` to an
     * endpoint without a `DELETE`. They are skipped otherwise. Turn it on for an environment that is
     * thrown away after the run. Defaults to `false`.
     *
     * @remarks
     * An API can choose otherwise, and so can an endpoint in `test-data.ts`. A change applies to the
     * next test run, without generating again.
     */
    readonly allowPermanent?: boolean | undefined;
    /**
     * The statuses that count as a refusal in generated tests, for APIs that answer with others than
     * the usual ones, such as `{ brokenValues: [400, 409] }`. Run `generate-api` after changing this.
     */
    readonly refusals?: IRefusalStatuses | undefined;
}

/**
 * What {@link defineConfig} accepts beside Playwright's own settings.
 *
 * @public
 */
export interface IApiSettings {
    /**
     * The APIs to generate typed clients for, each under a camelCase name of your choice. Tests call
     * them by that name, as in `api.shop`. Run `generate-api` after changing this.
     */
    readonly api?: Readonly<Record<string, IApiEntryConfig>> | undefined;
    /** The settings that every API shares. */
    readonly apiOptions?: IApiOptions | undefined;
}

/**
 * What to leave alone when `generate-ui` writes its test of links and images.
 *
 * @public
 */
export interface IUiLinkOptions {
    /** Paths that are not asked for, such as `/old/*`. A `*` stands for any text. */
    readonly ignore?: readonly string[] | undefined;
}

/**
 * How the generated UI tests check small screens.
 *
 * @public
 */
export interface IUiScreenOptions {
    /**
     * How wide the screen is, in CSS pixels. WCAG 1.4.10 asks for 320, so a wider screen can miss
     * problems.
     *
     * @defaultValue `320`
     */
    readonly width?: number | undefined;
}

/**
 * What a site calls a control: its exact accessible name, or a pattern that matches part of it.
 *
 * @public
 */
export type TUiWord = string | RegExp;

/**
 * What a site calls the controls that components find by name, when it is not in English. A component
 * that is given a name of its own uses that one.
 *
 * @example
 * ```ts
 * export default defineConfig({
 *     ui: { words: { next: 'Suivant', previous: 'Précédent', finish: 'Terminer' } },
 * });
 * ```
 *
 * @public
 */
export interface IUiWords {
    /** The button to the step, slide or page before, in `Stepper`, `Carousel` and `Pagination`. */
    readonly previous?: TUiWord | undefined;
    /** The button to the next step, slide or page, in `Stepper`, `Carousel` and `Pagination`. */
    readonly next?: TUiWord | undefined;
    /** The last button of a `Stepper`. */
    readonly finish?: TUiWord | undefined;
    /** The link or button to the first page of a `Pagination`. */
    readonly first?: TUiWord | undefined;
    /** The link or button to the last page of a `Pagination`. */
    readonly last?: TUiWord | undefined;
    /** The button that opens a `DatePicker`. */
    readonly chooseDate?: TUiWord | undefined;
    /** The button to the month before, in a `DatePicker`. */
    readonly previousMonth?: TUiWord | undefined;
    /** The button to the next month, in a `DatePicker`. */
    readonly nextMonth?: TUiWord | undefined;
    /** The button that starts and stops a `Carousel`. */
    readonly rotation?: TUiWord | undefined;
    /** What that button says while the slides move by themselves. A text matches part of it. */
    readonly rotatingLabel?: TUiWord | undefined;
}

/**
 * The settings of `generate-ui`, which writes tests for your page objects.
 *
 * @public
 */
export interface IUiOptions {
    /**
     * Where your page objects are, in TypeScript or JavaScript: a pattern such as
     * `tests/pages/*.page.ts`, or the file that exports them. The tests are written for each page class:
     * made with `definePage`, extending `BasePage`, or your own.
     *
     * With a pattern, `generate-ui` and `draft` write the `index.ts` beside them. Use `**` for folders
     * inside that one, as in `tests/pages/**\/*.page.ts`.
     *
     * @defaultValue `'tests/pages/index.ts'`
     */
    readonly pages?: string | undefined;
    /**
     * The file that exports the `test` and `expect` to use, such as your own fixtures. Defaults to
     * the generated `test` of your APIs when the config lists any, and to that of
     * `pw-booty-strap/pom` otherwise.
     */
    readonly fixtures?: string | undefined;
    /**
     * Whether to write accessibility tests, which need `@axe-core/playwright`. Set options such
     * as `{ failOn: 'critical' }` to change what they check. Defaults to `true`.
     */
    readonly accessibility?: boolean | IAccessibilityOptions | undefined;
    /**
     * Whether to write Lighthouse tests, which need `lighthouse` and Chromium. They check speed, good
     * practice, SEO and AI agents, on a computer and on a phone. Set their scores under
     * `desktop` and `mobile`. Defaults to `true` when `lighthouse` is installed.
     */
    readonly lighthouse?: boolean | ILighthouseOptions | undefined;
    /**
     * Whether to write tests that a page does not scroll sideways on a small screen, as WCAG 1.4.10
     * asks. It is 320 pixels wide, unless you give another width, as in `{ width: 375 }`. Defaults to
     * `true`.
     */
    readonly smallScreens?: boolean | IUiScreenOptions | undefined;
    /**
     * Whether to write tests that the parts of a page can be reached with the Tab key, and that the
     * focus never gets stuck. Defaults to `true`.
     */
    readonly keyboard?: boolean | undefined;
    /**
     * Whether to write a test that the links and images on your pages work. It asks for each address on
     * the same site once, without a sign-in. List paths to leave alone as `{ ignore: ['/old/*'] }`, in
     * which a `*` stands for any text. Defaults to `true`.
     */
    readonly links?: boolean | IUiLinkOptions | undefined;
    /**
     * Whether to write tests that pages stay closed without a sign-in, or hide the parts that need one.
     * They are for projects with a saved login, and for the pages where it makes a difference. Defaults
     * to `true`.
     */
    readonly signIn?: boolean | undefined;
    /**
     * Whether to write tests of what a page does with its API, for pages that name an `endpoint`, or
     * have `dataFrom` in `page-data.ts`. Defaults to `true`.
     */
    readonly apiData?: boolean | undefined;
    /**
     * What your site calls the controls that components find by name, when it is not in English, such
     * as `{ next: 'Suivant' }`. It applies to every component, also in the tests that you write.
     */
    readonly words?: IUiWords | undefined;
}

/**
 * The page object part of what {@link defineConfig} accepts beside Playwright's own settings.
 *
 * @public
 */
export interface IUiSettings {
    /** The page objects and kinds of UI tests to generate. Settings inside each kind apply on the next run. */
    readonly ui?: IUiOptions | undefined;
}

/** The options that choose a browser or a device, which do not matter for calls to an API. */
const BROWSER_OPTIONS: ReadonlySet<string> = new Set([
    'browserName',
    'channel',
    'defaultBrowserType',
    'deviceScaleFactor',
    'hasTouch',
    'isMobile',
    'screen',
    'userAgent',
    'viewport',
]);

/**
 * Describes the options of a project that can change what an API call does, such as its addresses.
 *
 * @param use - The options.
 * @returns A text that is the same for projects that differ only in their browser.
 */
function apiOptionsKey(use: object = {}): string {
    const own = Object.entries<unknown>({ ...use })
        .filter(([name]) => !BROWSER_OPTIONS.has(name))
        .toSorted(([one], [other]) => one.localeCompare(other));
    return JSON.stringify(own, (_name, value: unknown) =>
        typeof value === 'function' ? String(value) : value,
    );
}

/**
 * Turns a project's config into the one that the `clean-up` command runs: the same settings and
 * servers, but only the generated file that deletes what earlier runs left behind. Each project can
 * have its own addresses, so it runs once for all projects that differ only in their browser.
 *
 * @typeParam TTest - The test-scoped options.
 * @typeParam TWorker - The worker-scoped options.
 * @param config - The project's config.
 * @param output - The folder of the generated files, relative to the project root.
 * @returns The config of the command.
 */
function cleanUpConfig<TTest, TWorker>(
    config: PlaywrightTestConfig<TTest, TWorker>,
    output: string,
): PlaywrightTestConfig<TTest, TWorker> {
    const only = {
        testDir: resolve(output),
        testMatch: CLEAN_UP_FILE,
        testIgnore: [],
        grep: /.*/u,
        grepInvert: [],
        retries: 0,
    };
    const different = new Map(
        (config.projects ?? [{}])
            .toReversed()
            .map((project) => [apiOptionsKey(project.use), project]),
    );
    const projects = [...different.values()].toReversed().map(({ name, use }) => ({
        ...only,
        ...(name === undefined ? {} : { name }),
        ...(use === undefined ? {} : { use }),
    }));
    return { ...config, ...only, shard: null, workers: 1, reporter: 'line', projects };
}

/** How long `generate-ui` may take to read one page, which it opens up to four times. */
const READING_TIMEOUT = 90_000;

/** What generated tests look like to a project's `grep`. */
const SAMPLE_TESTS = {
    ui: `A page opens ${TAGS.layer.ui} ${TAGS.run.smoke} ${TAGS.run.noChanges} ${TAGS.generated}`,
    lighthouse: `A page is fast ${TAGS.layer.ui} ${TAGS.check.performance} ${TAGS.run.noChanges} ${TAGS.generated}`,
};

/**
 * Whether a project would run generated tests of a kind.
 *
 * @param project - The project filters.
 * @param kind - The kind of test.
 * @returns `true` when its `grep` and `grepInvert` let them through.
 */
function runsTests(
    project: Pick<Project, 'grep' | 'grepInvert'>,
    kind: keyof typeof SAMPLE_TESTS,
): boolean {
    const { grep, grepInvert } = project;
    // `match` starts from the beginning each time, unlike `test` with a global pattern.
    const matches = (patterns: Project['grep']): boolean =>
        [patterns ?? []].flat().some((pattern) => SAMPLE_TESTS[kind].search(pattern) !== -1);
    return (grep === undefined || matches(grep)) && !matches(grepInvert);
}

/**
 * Lists how each project that runs Lighthouse tests sets them up: with its own `lighthouseOptions`, or
 * else with those of the whole config.
 *
 * @typeParam TTest - The test-scoped options.
 * @typeParam TWorker - The worker-scoped options.
 * @param config - The project's config.
 * @returns The settings, one for each of those projects.
 */
function lighthouseOptionsOf<TTest, TWorker>(
    config: PlaywrightTestConfig<TTest, TWorker>,
): readonly unknown[] {
    const optionsOf = (use: unknown): unknown =>
        isRecord(use) ? use['lighthouseOptions'] : undefined;
    return (config.projects ?? [{}])
        .filter((project) => runsTests(project, 'lighthouse'))
        .map((project) => optionsOf(project.use) ?? optionsOf(config.use) ?? {});
}

/**
 * Lists the names of the projects that run before or after another one.
 *
 * @param project - The project.
 * @returns The names of its dependencies and of its teardown.
 */
function helperNames(project: Pick<Project, 'dependencies' | 'teardown'>): readonly string[] {
    const { dependencies = [], teardown } = project;
    return [...dependencies, ...(teardown === undefined ? [] : [teardown])];
}

/**
 * Lists the projects that must run along with another one: what it needs, what those need, and what
 * tidies up after them.
 *
 * @param projects - All projects.
 * @param chosen - The project.
 * @returns Them, each once.
 */
function neededProjects(
    projects: readonly Project[],
    chosen: Pick<Project, 'dependencies' | 'teardown'>,
): readonly Project[] {
    const names = new Set(helperNames(chosen));
    // A set also visits what is added to it on the way.
    for (const name of names) {
        for (const project of projects.filter((entry) => entry.name === name)) {
            helperNames(project).forEach((further) => names.add(further));
        }
    }
    return projects.filter(({ name }) => name !== undefined && names.has(name));
}

/**
 * Turns a project's config into the one that `generate-ui` reads the page objects with: the same
 * settings and servers, but only the file that reads them, in one browser project. The projects that
 * it depends on, such as one that signs in, still run first, and their teardown after it.
 *
 * @typeParam TTest - The test-scoped options.
 * @typeParam TWorker - The worker-scoped options.
 * @param config - The project's config.
 * @param reading - What the command asks for.
 * @returns The config of the command.
 * @throws An `Error` when no project runs UI tests, or the named one does not exist.
 */
function pageReadingConfig<TTest, TWorker>(
    config: PlaywrightTestConfig<TTest, TWorker>,
    reading: IPageReading,
): PlaywrightTestConfig<TTest, TWorker> {
    const { file, project, results } = reading;
    const outputDir = join(results, 'output');
    const projects = config.projects ?? [{}];
    const helpers = new Set(projects.flatMap((entry) => helperNames(entry)));
    const chosen =
        project === undefined
            ? projects.find((entry) => !helpers.has(entry.name ?? '') && runsTests(entry, 'ui'))
            : projects.find(({ name }) => name === project);
    if (chosen === undefined) {
        throw new Error(
            project === undefined
                ? 'No project in the config runs tests tagged @ui. Name one with --project.'
                : `The config has no project "${project}".`,
        );
    }
    return {
        ...config,
        grep: /.*/u,
        grepInvert: [],
        reporter: 'line',
        maxFailures: 0,
        shard: null,
        // Playwright empties this folder first, and the user's may hold the results of a test run.
        outputDir,
        projects: [
            ...neededProjects(projects, chosen).map((entry) => ({
                ...entry,
                outputDir,
            })),
            {
                ...chosen,
                outputDir,
                fullyParallel: true,
                repeatEach: 1,
                retries: 0,
                timeout: READING_TIMEOUT,
                testDir: dirname(file),
                testMatch: basename(file),
                testIgnore: [],
                grep: /.*/u,
                grepInvert: [],
            },
        ],
    };
}

/** This package's settings, as `defineConfig` keeps them on the config that it returns. */
interface IKeptSettings {
    /** `api` and `apiOptions`. */
    readonly [API_SETTINGS_KEY]?: IApiSettings;
    /** `ui`. */
    readonly [UI_SETTINGS_KEY]?: IUiSettings['ui'];
}

/**
 * Finds the value that wins when each may replace the ones before it.
 *
 * @typeParam TValue - The type of the values.
 * @param values - The values, from the weakest to the strongest.
 * @returns The last value that is set, or `undefined` when none is.
 */
function lastDefined<TValue>(values: readonly TValue[]): TValue | undefined {
    return values.findLast((value) => value !== undefined);
}

/**
 * Playwright's `defineConfig`, which also takes the APIs to generate typed clients for and the page
 * objects to generate tests for. Use it as the default export of `playwright.config.ts`, so that a
 * project has one config file.
 *
 * @remarks
 * Playwright receives only its own settings. `pw-booty-strap generate-api` reads `api` and
 * `apiOptions`, `pw-booty-strap generate-ui` reads `ui`, and each checks them in full. A project
 * that uses neither can keep Playwright's own `defineConfig`.
 *
 * A config can build on another, as an argument or with a spread. It keeps each of the three
 * settings that it does not set itself.
 *
 * @example
 * ```ts
 * import { defineConfig } from 'pw-booty-strap';
 *
 * export default defineConfig({
 *     testDir: './tests',
 *     use: { baseURL: 'https://shop.example.com' },
 *     api: {
 *         shop: { schema: 'https://shop.example.com/openapi.json' },
 *         delivery: { schema: 'docs/api-schema/delivery.yaml' },
 *     },
 * });
 * ```
 *
 * @typeParam TTest - The test-scoped options that `use` may set, as for Playwright's `defineConfig`.
 * @typeParam TWorker - The worker-scoped options that `use` may set.
 * @param config - Playwright's settings, `api`, `apiOptions` and `ui`.
 * @param configs - More Playwright settings, merged over the first as Playwright does.
 * @returns The Playwright config.
 *
 * @public
 */
export function defineConfig<TTest = object, TWorker = object>(
    config: PlaywrightTestConfig<TTest & IBaseFixtureOptions, TWorker> &
        IApiSettings &
        IUiSettings & {
            /** The browser engines, installed channels or Playwright devices to add as projects. */
            readonly browsers?: readonly TBrowser[] | undefined;
        },
    ...configs: PlaywrightTestConfig<TTest, TWorker>[]
): PlaywrightTestConfig<TTest, TWorker> {
    const { api, apiOptions, ui, browsers, ...playwright } = config;
    const merged = definePlaywrightConfig<TTest, TWorker>(playwright, ...configs);
    // From the weakest to the strongest: what `config` was built on, what it sets, what follows it.
    const layers: readonly (IKeptSettings & PlaywrightTestConfig<TTest, TWorker>)[] = [
        playwright,
        { [API_SETTINGS_KEY]: { api, apiOptions }, [UI_SETTINGS_KEY]: ui },
        ...configs,
    ];
    const settings: IApiSettings = {
        api: lastDefined(layers.map((layer) => layer[API_SETTINGS_KEY]?.api)),
        apiOptions: lastDefined(layers.map((layer) => layer[API_SETTINGS_KEY]?.apiOptions)),
    };
    const uiSettings = lastDefined(layers.map((layer) => layer[UI_SETTINGS_KEY]));
    const projects = withBrowserProjects(
        merged,
        browsers,
        Object.keys(settings.api ?? {}).length > 0,
        uiSettings !== undefined &&
            [uiSettings.accessibility, uiSettings.smallScreens, uiSettings.keyboard].some(
                (setting) => setting !== false,
            ),
        uiSettings !== undefined && uiSettings.lighthouse !== false,
    );
    const configured = withUiOptions(projects, uiSettings);
    keepRunningSettings({
        ...settings,
        ui: uiSettings,
        lighthouseOptions: lighthouseOptionsOf(configured),
    });
    if (process.env[CLEAN_UP_ENV] !== undefined) {
        return cleanUpConfig(configured, settings.apiOptions?.output ?? DEFAULT_API_OUTPUT);
    }
    const reading = process.env[PAGE_READING_ENV];
    if (reading !== undefined) {
        // Written by `generate-ui` of this same package.
        return pageReadingConfig(configured, JSON.parse(reading) as IPageReading);
    }
    // Symbols stay out of sight of code that lists the config's keys, but a spread copies them.
    return Object.assign(configured, {
        [API_SETTINGS_KEY]: settings,
        [UI_SETTINGS_KEY]: uiSettings,
    } satisfies IKeptSettings);
}
