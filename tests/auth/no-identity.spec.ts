import { createApiTest } from '../../src/api/index.ts';
import { defineIdentities } from '../../src/auth/index.ts';

const { test, expect } = createApiTest(
    {},
    {
        identities: defineIdentities(
            {
                admin: {
                    token: {
                        kind: 'fixed',
                        fingerprint: [],
                        persist: false,
                        acquire: async () =>
                            Promise.resolve({ accessToken: 'fixed', tokenType: 'Bearer' }),
                    },
                },
            },
            { directory: 'test-results/no-identity-auth' },
        ),
    },
);

test('without an identity, auth methods reject with guidance, and as() still works', async ({
    auth,
}) => {
    const failure = await auth.token().then(
        () => '',
        (error: unknown) => String(error),
    );
    expect(failure).toContain('test.use({ identity: { api:');
    expect(await auth.as('admin').token()).toBe('fixed');
});
