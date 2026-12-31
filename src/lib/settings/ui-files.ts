// What `defineConfig`, `generate-ui` and the generated UI tests must agree on.

/**
 * Where `defineConfig` keeps `ui` on the Playwright config that it returns. See
 * `api-settings-key.ts` for why it is a registered symbol.
 *
 * @internal
 */
export const UI_SETTINGS_KEY = Symbol.for('pw-booty-strap.ui-settings');

/**
 * The environment variable by which `generate-ui` tells `defineConfig` to run only the file that
 * reads the page objects. It holds an {@link IPageReading} as JSON.
 *
 * @internal
 */
export const PAGE_READING_ENV = 'PW_BOOTY_STRAP_PAGES';

/**
 * How the page objects are read.
 *
 * @internal
 */
export interface IPageReading {
    /** The absolute path of the file that reads them. */
    readonly file: string;
    /** The absolute folder for what it finds. */
    readonly results: string;
    /** The Playwright project to open pages in. Without it, the first that runs UI tests. */
    readonly project?: string | undefined;
}

/**
 * Where generated UI tests go, inside the folder of the tests.
 *
 * @internal
 */
export const GENERATED_UI_TESTS = 'generated/ui';

/**
 * The file, beside the page objects, in which users say what generated tests cannot know.
 *
 * @internal
 */
export const PAGE_DATA_FILE = 'page-data.ts';

/**
 * The file of the page objects when `ui.pages` is not set.
 *
 * @internal
 */
export const DEFAULT_PAGES = 'tests/pages/index.ts';

/**
 * How wide a small screen is when `ui.smallScreens` gives no width, in CSS pixels. WCAG 1.4.10 asks for
 * this one: it is that of a small phone, and of a laptop on which somebody zooms in to 400%.
 *
 * @internal
 */
export const SMALL_SCREEN_WIDTH = 320;

/**
 * How the name of the file that reads the page objects ends. The file is beside the generated UI
 * tests, and exists only while `generate-ui` runs.
 *
 * @internal
 */
export const PAGE_READER_FILE = 'read-pages.ts';

/**
 * The file, among the results of reading, with the names of all page objects.
 *
 * @internal
 */
export const PAGE_NAMES_FILE = 'pages.json';

/**
 * The endpoint that a page object uses.
 *
 * @internal
 */
export interface IPageApi {
    /** The API's slug. */
    readonly slug: string;
    /** The endpoint's path. */
    readonly endpoint: string;
    /** Its methods, in lower case. */
    readonly methods: readonly string[];
}

/**
 * What a page object says about itself, without a running site.
 *
 * @internal
 */
export interface IPageDescription {
    /** The names of its parts. */
    readonly parts: readonly string[];
    /** The endpoint that it uses. */
    readonly api?: IPageApi | undefined;
    /** The address that it gets its data from, when `page-data.ts` says so. */
    readonly dataFrom?: string | undefined;
    /** What somebody without a sign-in must not see, when `page-data.ts` says so. */
    readonly needsSignIn?: boolean | readonly string[] | undefined;
    /** Whether `page-data.ts` asks for a test of its form. */
    readonly hasForm?: boolean;
    /** Whether it does not say where it is, so that it cannot be opened, or is no page at all. */
    readonly hasNoAddress?: boolean;
    /** Why it could not be created. */
    readonly problem?: string;
}

/**
 * What a visitor to a page saw.
 *
 * @internal
 */
export interface IPageVisit {
    /** The names of its parts, for a page object that only its own `open` can create. */
    readonly parts?: readonly string[];
    /** The endpoint that it uses. */
    readonly api?: IPageApi | undefined;
    /** The address that it gets its data from, when `page-data.ts` says so. */
    readonly dataFrom?: string | undefined;
    /** The parts that were not visible, without those that `page-data.ts` lists already. */
    readonly hidden?: readonly string[];
    /** The part that appeared when the API failed. */
    readonly whenApiFails?: string | undefined;
    /** The part that appeared when the list was empty. */
    readonly whenEmpty?: string | undefined;
    /** Whether the list was empty to begin with, so that no part could appear. */
    readonly hadNothing?: boolean;
    /** Whether the answer did not hold one list, so that there was nothing to empty. */
    readonly hadNoList?: boolean;
    /** Whether the browser never asked for the page's data. */
    readonly wasNotAsked?: boolean;
    /** Where the visitor was sent instead. */
    readonly sentTo?: string | undefined;
    /** Why the page could not be opened. */
    readonly problem?: string;
}

/**
 * What a visitor without a sign-in saw, compared with somebody who has one.
 *
 * @internal
 */
export interface ISignedOutVisit {
    /**
     * What they did not see: `true` for the whole page, or some of its parts. `false` when they saw as
     * much as the other.
     */
    readonly needsSignIn?: boolean | readonly string[];
    /** Why the page could not be opened without a sign-in. */
    readonly problem?: string;
}
