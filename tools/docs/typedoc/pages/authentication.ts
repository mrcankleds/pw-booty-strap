import { placePages } from './definitions.ts';
import type { IPageDefinition, TEntry } from './definitions.ts';

/** The pages that are not about a provider, in sidebar order. */
const ENTRIES: readonly TEntry[] = [
    {
        label: 'Identities',
        lead: 'defineIdentities',
        names: [
            'env',
            'IDENTITY_DEFAULTS',
            'ICredentialContext',
            'IIdentities',
            'IIdentitiesOptions',
            'IIdentity',
            'IIdentityHandle',
            'IIdentityManager',
            'IResolvedIdentitiesOptions',
            'TCredentialNameIn',
            'TCredentialNameOf',
            'THandleOf',
            'TIdentityMap',
            'TIdentityName',
        ],
    },
    {
        label: 'Fixtures',
        lead: 'withIdentities',
        sources: ['src/auth/runtime/fixtures.ts'],
        names: [
            'IAuthFixture',
            'IIdentityChoice',
            'IIdentityTestFixtures',
            'IIdentityWorkerFixtures',
        ],
        supporting: ['TPlaywrightTestArgs', 'TPlaywrightWorkerArgs'],
    },
    {
        label: 'Tokens',
        introduction: 'What a token provider is, and what it is given to mint a token with.',
        names: [
            'IAuthLogger',
            'IStorageStateLoginContext',
            'IStorageStateLoginOptions',
            'IStorageStateProvider',
            'IToken',
            'ITokenLifetimeOptions',
            'ITokenProvider',
            'ITokenProviderContext',
            'ITokenRequestOptions',
            'TCredentialReadArgs',
            'TLoginInputs',
            'TSecret',
        ],
    },
];

/** The providers, in sidebar order. */
const PROVIDERS: readonly TEntry[] = [
    { label: 'JWT', lead: 'jwt', sources: ['src/auth/providers/jwt.ts'] },
    {
        label: 'OAuth2',
        lead: 'oauth2',
        sources: [
            'src/auth/providers/oauth2/OAuth2Provider.ts',
            'src/auth/providers/oauth2/TokenEndpointError.ts',
        ],
    },
    {
        label: 'Basic Credentials',
        lead: 'basicCredentials',
        sources: ['src/auth/providers/simple/basic-credentials.ts'],
    },
    {
        label: 'Custom Token',
        lead: 'customToken',
        sources: ['src/auth/providers/simple/custom-token.ts'],
    },
    { label: 'Static Token', lead: 'staticToken' },
    { label: 'UI Login', lead: 'uiLogin', sources: ['src/auth/providers/storage-state.ts'] },
    { label: 'Authenticator Codes', lead: 'totp', sources: ['src/auth/providers/totp.ts'] },
    {
        label: 'Login Request',
        lead: 'loginRequest',
        sources: ['src/auth/providers/login-request.ts'],
    },
];

/** The Authentication pages. */
export const AUTHENTICATION_PAGES: readonly IPageDefinition[] = [
    ...placePages(ENTRIES, 'auth', 'auth', ['Authentication']),
    ...placePages(PROVIDERS, 'auth/providers', 'auth', ['Authentication', 'Providers']),
];
