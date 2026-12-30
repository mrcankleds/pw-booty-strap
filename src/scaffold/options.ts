// The choices and defaults of a new project are defined here once. Types are derived from the
// constants, so the CLI help, validation and generated files cannot drift apart.

import type { IAiSettings } from './ai/index.ts';
import type { ILintSettings } from './lint/index.ts';
import { isBrowser, unknownBrowser, type TBrowser } from '../browsers/names.ts';

/** Browser engines and installed channels shown in the CLI help. @internal */
export const BROWSERS = [
    'chromium',
    'firefox',
    'webkit',
    'chrome',
    'msedge',
] as const satisfies readonly TBrowser[];

/**
 * Package managers whose install and run commands the generated project can use.
 *
 * @internal
 */
export const PACKAGE_MANAGERS = ['bun', 'npm', 'pnpm', 'yarn'] as const;

/**
 * A supported package manager.
 *
 * @internal
 */
export type TPackageManager = (typeof PACKAGE_MANAGERS)[number];

/**
 * Browsers used when none are requested. Only Chromium is chosen to keep the first download small.
 *
 * @internal
 */
export const DEFAULT_BROWSERS: readonly TBrowser[] = ['chromium'];

/**
 * Package manager used when none is requested.
 *
 * @internal
 */
export const DEFAULT_PACKAGE_MANAGER: TPackageManager = 'npm';

/**
 * The folder of a new project's tests.
 *
 * @internal
 */
export const DEFAULT_TESTS_DIR = 'tests';

/**
 * The commands each package manager uses to install dependencies, to add development
 * dependencies at exactly the version given, and to run a locally installed binary, such as
 * `playwright`.
 *
 * @internal
 */
export const PACKAGE_MANAGER_COMMANDS = {
    bun: { install: 'bun install', addExact: 'bun add --dev --exact', exec: 'bunx' },
    npm: { install: 'npm install', addExact: 'npm install --save-dev --save-exact', exec: 'npx' },
    pnpm: {
        install: 'pnpm install',
        addExact: 'pnpm add --save-dev --save-exact',
        exec: 'pnpm exec',
    },
    yarn: { install: 'yarn install', addExact: 'yarn add --dev --exact', exec: 'yarn' },
} as const satisfies Record<TPackageManager, { install: string; addExact: string; exec: string }>;

/**
 * Validated options for {@link scaffoldProject}.
 *
 * @remarks
 * Obtain an instance from {@link resolveOptions} unless the values are already known to be valid.
 *
 * @internal
 */
export interface IScaffoldOptions {
    /** Directory to write the project to. It is created if it does not exist. */
    readonly targetDir: string;
    /** Browsers to configure, in the order they appear in `playwright.config.ts`. */
    readonly browsers: readonly TBrowser[];
    /** Package manager that the generated scripts and next-step commands assume. */
    readonly packageManager: TPackageManager;
    /** Whether to add a page-object starter that uses `pw-booty-strap/pom`. */
    readonly pom: boolean;
    /** Whether to add typed OpenAPI support: a config file, a schema folder and `api:generate`. */
    readonly api: boolean;
    /** Whether to add an identities starter that uses `pw-booty-strap/auth`. */
    readonly auth: boolean;
    /** The folder for specs and their helpers, relative to `targetDir` and with forward slashes. */
    readonly testsDir: string;
    /** The site's address for `baseURL`, or `undefined` to leave that setting commented out. */
    readonly url?: string | undefined;
    /** How to write an ESLint config, or `undefined` for none. */
    readonly lint?: ILintSettings | undefined;
    /** Which AI assistants get a skill, or `undefined` for none. */
    readonly ai?: IAiSettings | undefined;
}

/**
 * Unvalidated options, for example taken directly from command-line flags.
 *
 * @internal
 */
export interface IRawOptions {
    /** Directory to write the project to. */
    readonly targetDir: string;
    /**
     * Comma-separated browser names, such as `"chromium,firefox"`.
     *
     * @defaultValue `DEFAULT_BROWSERS`, which is `["chromium"]`
     */
    readonly browsers?: string | undefined;
    /**
     * Package manager name.
     *
     * @defaultValue The manager named by `npm_config_user_agent`, otherwise
     * `DEFAULT_PACKAGE_MANAGER`
     */
    readonly packageManager?: string | undefined;
    /**
     * Add a page-object starter that uses `pw-booty-strap/pom`.
     *
     * @defaultValue `false`
     */
    readonly pom?: boolean | undefined;
    /**
     * Add typed OpenAPI support using `pw-booty-strap/api`.
     *
     * @defaultValue `false`
     */
    readonly api?: boolean | undefined;
    /**
     * Add token handling and an example spec using `pw-booty-strap/auth`.
     *
     * @defaultValue `false`
     */
    readonly auth?: boolean | undefined;
    /**
     * The folder for specs and their helpers, relative to `targetDir` and with forward slashes.
     *
     * @defaultValue `DEFAULT_TESTS_DIR`, which is `"tests"`
     */
    readonly testsDir?: string | undefined;
    /** The address of the site to test, such as `"https://staging.example.com"`. */
    readonly url?: string | undefined;
    /**
     * Add ESLint, with rules that find mistakes in tests.
     *
     * @defaultValue `false`
     */
    readonly lint?: boolean | undefined;
    /**
     * Which AI assistants get a skill, already checked.
     *
     * @defaultValue None
     */
    readonly ai?: IAiSettings | undefined;
}

/**
 * Parses and validates a comma-separated browser list.
 *
 * Spaces (`"a, b"`) and stray commas (`"a,,b"`) are tolerated, and duplicates collapse to
 * their first occurrence so that the order given is kept.
 *
 * @param list - The comma-separated names, or `undefined` for the default browsers.
 * @returns The browsers to configure, in order and without duplicates.
 * @throws {@link OptionsError} If the list is empty or names an unknown browser.
 */
function parseBrowsers(list: string | undefined): readonly TBrowser[] {
    const names =
        list === undefined
            ? DEFAULT_BROWSERS
            : list
                  .split(',')
                  .map((name) => name.trim())
                  .filter((name) => name !== '');
    if (names.length === 0) {
        throw new OptionsError(`No browsers given. Choose from: ${BROWSERS.join(', ')}.`);
    }

    const browsers: TBrowser[] = [];
    for (const name of names) {
        if (!isBrowser(name)) {
            throw new OptionsError(unknownBrowser(name, '--browsers'));
        }
        if (!browsers.includes(name)) {
            browsers.push(name);
        }
    }
    return browsers;
}

/**
 * Checks the address of a site and writes it the way `baseURL` needs it.
 *
 * @remarks
 * The messages do not repeat the address, because it can hold a password or a token.
 *
 * @param address - The address as typed.
 * @returns The address without a final slash or, if it has a path, with one. Without that slash the
 * browser would replace the last part of the path instead of adding to it.
 * @throws {@link OptionsError} If it is not a complete web address, or holds more than a config
 * should.
 */
function parseSiteAddress(address: string): string {
    // Checked as text too, because `URL` also accepts forms such as "https:example.com".
    if (!/^https?:\/\//iu.test(address) || !URL.canParse(address)) {
        throw new OptionsError(
            '--url needs a complete address, such as https://staging.example.com or http://localhost:3000.',
        );
    }
    const { origin, pathname, username, password, search, hash } = new URL(address);
    if (username !== '' || password !== '') {
        throw new OptionsError(
            'Leave the user name and password out of --url, because it is saved in your Playwright config. Playwright has a setting for them, httpCredentials, which can read environment variables.',
        );
    }
    if (search !== '' || hash !== '') {
        throw new OptionsError(
            'Leave out the part of --url that starts with ? or #. Tests add their own path to the address.',
        );
    }
    return pathname === '/' ? origin : `${origin}${pathname}${pathname.endsWith('/') ? '' : '/'}`;
}

/**
 * Narrows a string to one member of a readonly list of string literals.
 *
 * @typeParam T - The union of accepted literals.
 * @param values - The accepted values.
 * @param value - The string to test.
 * @returns `true` if `value` appears in `values`.
 */
const isOneOf = <T extends string>(values: readonly T[], value: string): value is T =>
    values.some((candidate) => candidate === value);

/**
 * Checks whether a string names a supported package manager.
 *
 * @param value - The string to test.
 * @returns `true` if `value` is one of {@link PACKAGE_MANAGERS}, which narrows it to
 * {@link TPackageManager}.
 */
const isPackageManager = (value: string): value is TPackageManager =>
    isOneOf(PACKAGE_MANAGERS, value);

/**
 * Derives the package manager that launched the current process from an `npm_config_user_agent`
 * value, such as `"pnpm/9.0.0 npm/? node/v22.0.0 darwin arm64"`.
 *
 * @param userAgent - The environment variable's value, if set.
 * @returns The manager named by the first token, or `DEFAULT_PACKAGE_MANAGER` if the value
 * is absent or names an unsupported manager.
 */
const detectPackageManager = (userAgent: string | undefined): TPackageManager => {
    // The manager is the part of the first space-separated token before the "/".
    const name = userAgent?.trim().split(' ')[0]?.split('/')[0];
    return name !== undefined && isPackageManager(name) ? name : DEFAULT_PACKAGE_MANAGER;
};

/**
 * Thrown by {@link resolveOptions} when an option is invalid.
 *
 * @remarks
 * The message names the offending value and lists the accepted choices, so it can be shown to
 * users as it is.
 *
 * @internal
 */
export class OptionsError extends Error {
    /** Identifies the error type, for example when it is logged. */
    public override readonly name = 'OptionsError';
}

/**
 * Validates raw options and fills in defaults.
 *
 * @remarks
 * Browser names are trimmed, and empty entries and duplicates are ignored. The first occurrence
 * of each browser decides its position.
 *
 * @example
 * ```ts
 * const options = resolveOptions({ targetDir: 'my-tests', browsers: 'firefox, webkit' });
 * // options.browsers is ["firefox", "webkit"]
 * ```
 *
 * @param raw - The options to validate.
 * @returns Options that are safe to pass to {@link scaffoldProject}.
 * @throws {@link OptionsError} If the package manager or any browser is unknown, the browser list is
 * empty, or the site's address cannot be used.
 *
 * @internal
 */
export function resolveOptions(raw: IRawOptions): IScaffoldOptions {
    const packageManager =
        raw.packageManager ?? detectPackageManager(process.env['npm_config_user_agent']);
    if (!isPackageManager(packageManager)) {
        throw new OptionsError(
            `Unknown package manager "${packageManager}". Choose one of: ${PACKAGE_MANAGERS.join(', ')}.`,
        );
    }

    const testsDir = raw.testsDir ?? DEFAULT_TESTS_DIR;
    return {
        targetDir: raw.targetDir,
        browsers: parseBrowsers(raw.browsers),
        packageManager,
        pom: raw.pom ?? false,
        api: raw.api ?? false,
        auth: raw.auth ?? false,
        testsDir,
        url: raw.url === undefined ? undefined : parseSiteAddress(raw.url),
        // A new project has a `tsconfig.json` that includes its tests.
        lint: raw.lint === true ? { files: `${testsDir}/**/*.ts`, hasTypes: true } : undefined,
        ai: raw.ai,
    };
}
