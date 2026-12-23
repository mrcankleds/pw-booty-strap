// Compile-time tests for the typed identities surface: `bun run typecheck` fails if any
// `@ts-expect-error` below stops being an error. Nothing here runs.

import { test as base, type APIResponse, type TestType } from '@playwright/test';
import { createApiTest, type TCredential } from 'pw-booty-strap/api';
import {
    defineIdentities,
    env,
    withIdentities,
    type IIdentityTestFixtures,
    type IIdentityWorkerFixtures,
    type ITokenProvider,
    type TCredentialNameOf,
    type TIdentityName,
    type TSecret,
} from 'pw-booty-strap/auth';
import { BasePage } from 'pw-booty-strap/pom';

declare const PROVIDER: ITokenProvider;

/** A page object for the composition check. */
class ExamplePage extends BasePage {
    public readonly path = '/';
}

const IDENTITIES = defineIdentities(
    {
        admin: { token: PROVIDER, credentials: { billing: PROVIDER } },
        viewer: { token: PROVIDER },
        robot: { credentials: { legacy: PROVIDER } },
    },
    { defaultApiIdentity: 'admin', defaultUiIdentity: 'viewer' },
);
type TIdentities = typeof IDENTITIES.identities;

// Identity names are inferred.
const NAME: TIdentityName<TIdentities> = 'admin';
// @ts-expect-error -- "admn" is not a declared identity
const UNKNOWN_NAME: TIdentityName<TIdentities> = 'admn';
const UNKNOWN_DEFAULT = defineIdentities(
    { admin: {} },
    // @ts-expect-error -- the default API identity must be declared
    { defaultApiIdentity: 'root' },
);
const UNKNOWN_UI_DEFAULT = defineIdentities(
    { admin: {} },
    // @ts-expect-error -- the default UI identity must be declared
    { defaultUiIdentity: 'root' },
);

// Credential names are inferred per identity: `token` is "default".
const ADMIN_CREDENTIAL: TCredentialNameOf<TIdentities['admin']> = 'billing';
const ROBOT_CREDENTIAL: TCredentialNameOf<TIdentities['robot']> = 'legacy';
// @ts-expect-error -- robot has no token, so no "default" credential
const ROBOT_DEFAULT: TCredentialNameOf<TIdentities['robot']> = 'default';

// The fixtures, as `withIdentities` will add them to a Playwright `test`.
declare const identityTest: TestType<
    IIdentityTestFixtures<TIdentities>,
    IIdentityWorkerFixtures<TIdentities>
>;
identityTest.use({ identity: { api: 'admin', ui: 'viewer' } });
identityTest.use({ identity: { ui: 'viewer' } });
identityTest.use({ identity: { api: undefined } });
// @ts-expect-error -- "admn" is not a declared identity
identityTest.use({ identity: { api: 'admn' } });
// @ts-expect-error -- "viewr" is not a declared identity
identityTest.use({ identity: { ui: 'viewr' } });
// @ts-expect-error -- a bare name does not say which side it means
identityTest.use({ identity: 'admin' });

identityTest('identity handles', async ({ auth, identities }) => {
    await auth.token();
    await auth.token('billing');
    await auth.as('admin').token('billing');
    await auth.as('robot').header('legacy');
    await identities.handle('viewer').invalidate('default');
    // @ts-expect-error -- no identity declares "nope"
    await auth.token('nope');
    // @ts-expect-error -- viewer has no "billing" credential
    await auth.as('viewer').token('billing');
    // @ts-expect-error -- "admn" is not a declared identity
    auth.as('admn');
});

// `withIdentities` and `createApiTest` give the same precise names.
const identityBase = withIdentities(base, IDENTITIES);
identityBase.use({ identity: { api: 'admin' } });
// @ts-expect-error -- "admn" is not a declared identity
identityBase.use({ identity: { api: 'admn' } });
identityBase('as()', async ({ auth }) => {
    await auth.as('admin').token('billing');
    // @ts-expect-error -- viewer has no "billing" credential
    await auth.as('viewer').token('billing');
    // @ts-expect-error -- "admn" is not a declared identity
    auth.as('admn');
});

const apiTest = createApiTest({}, { identities: IDENTITIES }).test;
apiTest.use({ identity: { api: 'robot' } });
// @ts-expect-error -- "admn" is not a declared identity
apiTest.use({ identity: { ui: 'admn' } });
apiTest('apiAs', ({ apiAs }) => {
    apiAs('admin');
    // @ts-expect-error -- "admn" is not a declared identity
    apiAs('admn');
});

// One test object serves the pom fixtures (`web`, `http`) and the api and auth fixtures
// (`api`, `apiAs`, `auth`): the names do not collide and need no cast.
apiTest('web, http, api, apiAs and auth together', async ({ web, http, api, apiAs, auth }) => {
    const page: BasePage = web.create(ExamplePage);
    const response: APIResponse = await http.get('/status');
    const header: string = await auth.header();
    const admin = apiAs('robot');
    // @ts-expect-error -- "admn" is not a declared identity
    apiAs('admn');
    return [page, response, header, admin, api];
});

// Without identities, no identity can be chosen.
const plainTest = createApiTest({}).test;
// @ts-expect-error -- no identities were declared
plainTest.use({ identity: { api: 'admin' } });

// Credential suppliers may take the context or nothing at all.
const zeroArg: TCredential = () => 'key';
const asyncZeroArg: TCredential = async () => Promise.resolve('key');
const withContext: TCredential = async ({ identity, forceRefresh }) => {
    if (forceRefresh) {
        await identity?.invalidate();
    }
    return (await identity?.token()) ?? '';
};
// @ts-expect-error -- a supplier must return a string
const wrongReturn: TCredential = () => 1;

// Secrets are values or lazy getters, such as `env()`.
const SECRETS: readonly TSecret[] = [
    'literal',
    env('API_TOKEN'),
    () => undefined,
    async () => Promise.resolve('s'),
];

export const CHECKED = [
    IDENTITIES,
    NAME,
    UNKNOWN_NAME,
    UNKNOWN_DEFAULT,
    UNKNOWN_UI_DEFAULT,
    ADMIN_CREDENTIAL,
    ROBOT_CREDENTIAL,
    ROBOT_DEFAULT,
    zeroArg,
    asyncZeroArg,
    withContext,
    wrongReturn,
    SECRETS,
] as const;
