// `defineIdentities` and `env`: the entry points of an identities file. Both run when the file is
// imported, so neither reads a secret; secrets are read lazily when a token is first needed.

import { assertSafeName, DEFAULT_IDENTITIES_DIRECTORY } from './internal/shared.ts';
import type {
    IIdentities,
    IIdentitiesOptions,
    IResolvedIdentitiesOptions,
    TIdentityMap,
    TIdentityName,
} from './types.ts';

/**
 * The defaults of the `directory` and `refreshBefore` settings of {@link IIdentitiesOptions}.
 *
 * @public
 */
export const IDENTITY_DEFAULTS = {
    /** Where cached tokens and storage states are written. */
    directory: DEFAULT_IDENTITIES_DIRECTORY,
    /** How long before expiry a token is renewed, in milliseconds. */
    refreshBefore: 60_000,
} as const;

/**
 * Checks one identity's name, credential names and token configuration.
 *
 * @param name - The identity name.
 * @param identity - The identity declaration.
 * @throws An `Error` when a name is unsafe or both `token` and `credentials.default` are set.
 */
function assertValidIdentity(name: string, identity: TIdentityMap[string]): void {
    assertSafeName('identity', name);
    for (const credential of Object.keys(identity.credentials ?? {})) {
        assertSafeName('credential', credential);
    }
    if (identity.token !== undefined && identity.credentials?.['default'] !== undefined) {
        throw new Error(
            `The identity "${name}" sets both \`token\` and \`credentials.default\`; set one.`,
        );
    }
}

/**
 * Checks that the default identities, when given, are declared.
 *
 * @param identities - The declared identities.
 * @param options - The options that hold the defaults.
 * @throws An `Error` naming the option when its identity is not declared.
 */
function assertDefaultIdentities(identities: TIdentityMap, options: IIdentitiesOptions): void {
    for (const option of ['defaultApiIdentity', 'defaultUiIdentity'] as const) {
        const name = options[option];
        if (name !== undefined && !Object.hasOwn(identities, name)) {
            throw new Error(`The identity "${name}" of \`${option}\` is not declared.`);
        }
    }
}

/**
 * Declares the identities that tests can run as. Names and credential names are inferred, so
 * `test.use({ identity: { api: "admn" } })` and `auth.token("nope")` fail to compile.
 *
 * @example
 * ```ts
 * export const IDENTITIES = defineIdentities(
 *     {
 *         admin: { token: oauth2.clientCredentials({ tokenUrl, clientId, clientSecret: env('ADMIN_SECRET') }) },
 *         viewer: { storageState: uiLogin(async ({ page }) => signIn(page)) },
 *     },
 *     { defaultApiIdentity: 'admin', defaultUiIdentity: 'viewer' },
 * );
 * ```
 *
 * @typeParam TIdentities - The identity map, inferred from the argument.
 * @param identities - The identities by name.
 * @param options - Where tokens are cached, when they are renewed, and the default identities.
 * @returns The identities with their options resolved.
 * @throws An `Error` when a name has characters other than letters, digits, `_` and `-`, when an
 *   identity sets both `token` and `credentials.default`, when a default identity is not
 *   declared, when `refreshBefore` is negative or not finite, or when `renewTimeout` is not a finite
 *   number above zero.
 *
 * @public
 */
export function defineIdentities<const TIdentities extends TIdentityMap>(
    identities: TIdentities,
    options: IIdentitiesOptions<TIdentityName<TIdentities>> = {},
): IIdentities<TIdentities> {
    for (const [name, identity] of Object.entries(identities)) {
        assertValidIdentity(name, identity);
    }
    assertDefaultIdentities(identities, options);
    const refreshBefore = options.refreshBefore ?? IDENTITY_DEFAULTS.refreshBefore;
    if (!Number.isFinite(refreshBefore) || refreshBefore < 0) {
        throw new Error('`refreshBefore` must be a finite, non-negative number of milliseconds.');
    }
    const { renewTimeout } = options;
    if (renewTimeout !== undefined && (!Number.isFinite(renewTimeout) || renewTimeout <= 0)) {
        throw new Error('`renewTimeout` must be a finite number of milliseconds above zero.');
    }
    const resolved: IResolvedIdentitiesOptions<TIdentityName<TIdentities>> = {
        ...options,
        directory: options.directory ?? IDENTITY_DEFAULTS.directory,
        refreshBefore,
    };
    return { identities, options: resolved };
}

/**
 * Reads a secret from an environment variable when it is needed, not when the identities file is
 * imported, so tests that do not use the identity run without it.
 *
 * @example
 * ```ts
 * staticToken(env('API_TOKEN'));
 * ```
 *
 * @param name - The environment variable name.
 * @returns A function that returns the variable's value.
 * @throws An `Error`, when the returned function is called, if the variable is unset or empty. The
 *   message names the variable, never a value.
 *
 * @public
 */
export function env(name: string): () => string {
    return () => {
        const value = process.env[name];
        if (value === undefined || value === '') {
            throw new Error(`Missing environment variable ${name}`);
        }
        return value;
    };
}
