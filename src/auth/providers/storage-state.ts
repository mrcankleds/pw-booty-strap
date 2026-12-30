// `uiLogin`: the storage-state producer that logs in through the browser once and reuses the result.

import { definedOnly } from '../../lib/values/index.ts';
import type { ITotp } from './totp.ts';
import type { IStorageStateLoginContext, IStorageStateProvider, TLoginInputs } from '../types.ts';

/** How long a saved storage state is reused when `maxAge` is not given: one hour. */
const DEFAULT_MAX_AGE = 3_600_000;

/**
 * Options for {@link uiLogin}.
 */
export interface IUiLoginOptions {
    /**
     * How long a saved storage state is reused, in milliseconds. A state is also discarded when its
     * session cookie has expired.
     *
     * @defaultValue `3600000` (one hour).
     */
    readonly maxAge?: number;
    /**
     * The name of the cookie that keeps the user signed in. The login is repeated when this cookie
     * has expired, whatever happens to the others.
     *
     * @defaultValue Every cookie that scripts cannot read (`HttpOnly`).
     */
    readonly sessionCookie?: string;
    /**
     * Also saves `sessionStorage`, and puts it back in each tab that a test opens. Set it when the
     * site keeps its login there, as Microsoft's MSAL does by default. Tests then start signed out
     * without it.
     *
     * @defaultValue `false`
     */
    readonly sessionStorage?: boolean;
    /**
     * Gives the login a virtual device for passkeys, and saves the passkeys with it. Needs
     * Playwright 1.65 or later.
     *
     * @defaultValue `false`
     */
    readonly passkeys?: boolean;
}

/**
 * Logs in on a page of a fresh browser context.
 *
 * @typeParam TInputs - The inputs of the login.
 * @param context - The page, identity and base URL, and the value of each input by its name. An input
 *   made with `totp` is a function that makes the code.
 *
 * @public
 */
export type TUiLogin<TInputs extends TLoginInputs = TLoginInputs> = (
    context: IStorageStateLoginContext & {
        readonly [TName in keyof TInputs]: TInputs[TName] extends ITotp
            ? () => Promise<string>
            : string;
    },
) => Promise<void>;

/** A login, whatever its inputs are called. */
type TAnyLogin = (context: never) => Promise<void>;

/**
 * Names that an input cannot have, because every login is given something else by that name.
 *
 * @public
 */
export type TReservedInputs = { readonly [TName in keyof IStorageStateLoginContext]?: never };

/**
 * Describes how to log in through the UI. The identity's browser state is saved to
 * `<directory>/state/<identity>.<hash>.json` (with IndexedDB) and reused by every worker and run while it is fresh. The hash covers
 * the project's `baseURL`, so staging and production never share cookies, and the login itself: its
 * source text, its `inputs` and `maxAge`.
 *
 * @remarks
 * Give the user and password as `inputs`, rather than reading them inside the function. A saved
 * state belongs to the source text of the function, and that text does not change when something it
 * reads from outside does, such as an environment variable or a constant: a run for a new user could
 * then go on as the previous one. An input without a value is an error.
 *
 * With `withIdentities`, the login uses the project's browser settings, such as `proxy`,
 * `ignoreHTTPSErrors`, `httpCredentials`, `locale` and `viewport`, but never its `storageState`. Of
 * these, `httpCredentials`, `extraHTTPHeaders`, `clientCertificates` and `locale` are part of the
 * hash, because they can change who is logged in or what the site saves for them; a header that is
 * different in each run therefore logs in each time. The others only change how the site is shown or
 * reached, so projects for several browsers and devices share one login. When such a setting does
 * choose the user or the site, make it an input as well.
 *
 * The login may take as long as one test, and that time is not taken from the test. It gives up a
 * little earlier, with an error that names the identity and the step that failed. After three
 * failures in one run it is not tried again, so that the site does not lock the account.
 *
 * Nothing that the login does is recorded: no step, trace, screenshot or video holds the password.
 *
 * @example
 * ```ts
 * shopper: {
 *     storageState: uiLogin(
 *         { email: env('SHOPPER_EMAIL'), password: env('SHOPPER_PASSWORD') },
 *         async ({ page, email, password }) => {
 *             await page.goto('/login');
 *             await page.getByLabel('Email').fill(email);
 *             await page.getByLabel('Password').fill(password);
 *             await page.getByRole('button', { name: 'Sign in' }).click();
 *             await page.waitForURL('**\/account');
 *         },
 *     ),
 * },
 * ```
 *
 * @example
 * A login that depends on nothing from outside needs no inputs:
 * ```ts
 * demo: {
 *     storageState: uiLogin(async ({ page }) => {
 *         await page.goto('/demo');
 *         await page.getByRole('button', { name: 'Try the demo' }).click();
 *     }),
 * },
 * ```
 *
 * @param inputs - What the login needs, such as the user and password.
 * @param login - Logs in on a page of a fresh browser context.
 * @param options - How long the saved state is reused.
 * @returns The storage-state provider for an identity.
 *
 * @public
 */
export function uiLogin<const TInputs extends TLoginInputs>(
    inputs: TInputs & TReservedInputs,
    login: TUiLogin<TInputs>,
    options?: IUiLoginOptions,
): IStorageStateProvider;
export function uiLogin(
    login: (context: IStorageStateLoginContext) => Promise<void>,
    options?: IUiLoginOptions,
): IStorageStateProvider;
export function uiLogin(
    first: TLoginInputs | TAnyLogin,
    second?: TAnyLogin | IUiLoginOptions,
    third?: IUiLoginOptions,
): IStorageStateProvider {
    const [inputs, login, options = {}] =
        typeof first === 'function' ? [{}, first, second] : [first, second, third];
    if (typeof login !== 'function' || typeof options === 'function') {
        throw new TypeError('uiLogin() needs a function that logs in, after its inputs if any.');
    }
    const { maxAge = DEFAULT_MAX_AGE, ...others } = options;
    return {
        maxAge,
        inputs,
        // The overloads have checked that the login only asks for the inputs that it is given.
        login: login as IStorageStateProvider['login'],
        ...definedOnly(others),
    };
}
