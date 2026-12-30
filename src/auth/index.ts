/**
 * Tokens and identities for Playwright tests, to be published as `pw-booty-strap/auth`.
 *
 * @remarks
 * Declare who tests can run as with {@link defineIdentities}; read secrets lazily with
 * {@link env}. Nothing here imports hey-api or zod.
 *
 * @packageDocumentation
 */

export { defineIdentities, env, IDENTITY_DEFAULTS } from './define.ts';
export { jwt, signJwt } from './providers/jwt.ts';
export type { IJwtOptions, IJwtProvider, TJwtAlgorithm } from './providers/jwt.ts';
export { withIdentities } from './runtime/fixtures.ts';
export type {
    TIdentityTest,
    TPlaywrightTestArgs,
    TPlaywrightWorkerArgs,
} from './runtime/fixtures.ts';
export { uiLogin } from './providers/storage-state.ts';
export type { IUiLoginOptions, TReservedInputs, TUiLogin } from './providers/storage-state.ts';
export { oauth2, TokenEndpointError } from './providers/oauth2/index.ts';
export type {
    IOAuth2Common,
    TOAuth2ClientAuth,
    TOAuth2Endpoint,
    TOAuth2Options,
} from './providers/oauth2/index.ts';
export { basicCredentials } from './providers/simple/index.ts';
export type { IBasicCredentialsOptions } from './providers/simple/index.ts';
export { customToken } from './providers/simple/index.ts';
export type {
    ICustomTokenOptions,
    IMemoryCustomTokenOptions,
    IPersistedCustomTokenOptions,
} from './providers/simple/index.ts';
export { loginRequest } from './providers/login-request.ts';
export type { ILoginRequestOptions, TLoginExtract } from './providers/login-request.ts';
export { totp } from './providers/totp.ts';
export type { ITotp, ITotpOptions } from './providers/totp.ts';
export { staticToken } from './providers/simple/index.ts';
export type * from './types.ts';
