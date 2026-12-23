// Credential suppliers and security-scheme descriptions of `pw-booty-strap/api`.

import type { ICredentialContext } from '../../auth/types.ts';

export type {
    ICredentialContext,
    IIdentityHandle,
    ITokenRequestOptions,
} from '../../auth/types.ts';

/**
 * Supplies one credential, such as an API key or a bearer token, when a request needs it.
 *
 * @remarks
 * A function rather than a value, so secrets stay in environment variables and can be fetched
 * lazily. For HTTP basic, return `"user:password"`. The context names the test's identity, if
 * any; suppliers that ignore it can take no parameters. `tokenFor` picks that identity's token.
 *
 * @example
 * ```ts
 * const BEARER: TCredential = async ({ identity }) =>
 *     (await tokenFor(identity, 'shop')) ?? process.env['SHOP_TOKEN'] ?? '';
 * ```
 *
 * @param context - The test's API identity and whether the token should be renewed.
 * @returns The credential value.
 *
 * @public
 */
export type TCredential = (context: ICredentialContext) => string | Promise<string>;

/**
 * The `auth` block of an API: one {@link TCredential} per security scheme name.
 *
 * @remarks
 * Every scheme that an operation lists is a required key, so the compiler insists on credentials
 * whenever the API needs them. An API without schemes gets an empty block.
 *
 * @typeParam TScheme - The security scheme names, as written in the OpenAPI document.
 *
 * @public
 */
export type TApiAuth<TScheme extends string> = Readonly<Record<TScheme, TCredential>>;

/**
 * How a security scheme sends its credential, as declared in the OpenAPI document.
 *
 * @remarks
 * `oauth2` and `openIdConnect` are sent as a bearer token. Other HTTP schemes, such as digest,
 * are not supported and are left out by the generator.
 *
 * @public
 */
export type TSecurityScheme =
    | {
          /** The scheme kind. */
          readonly type: 'apiKey';
          /** Where the key is sent. */
          readonly in: 'header' | 'query' | 'cookie';
          /** The header, query parameter or cookie name. */
          readonly name: string;
      }
    | {
          /** The scheme kind. */
          readonly type: 'http';
          /** How the credential is sent. */
          readonly scheme: 'bearer' | 'basic';
      }
    | {
          /** The scheme kind. The credential is a bearer token. */
          readonly type: 'oauth2' | 'openIdConnect';
      };
