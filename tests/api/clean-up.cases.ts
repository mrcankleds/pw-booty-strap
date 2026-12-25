// Tests that create things and leave them for clean-up. Run by `clean-up.spec.ts`, never on their own.

import type { APIRequestContext } from '@playwright/test';
import * as z from 'zod';
import { createApiTest, tokenFor, type IApiDefinition } from '../../src/api/index.ts';
import { defineIdentities, staticToken, uiLogin } from '../../src/auth/index.ts';
import { TEAM_API, type ITeamOperations } from './.generated/team/index.ts';

const URL_IN_USE = process.env['CLEAN_UP_URL'] ?? '';
const NEW_MEMBER = { name: 'SECRET-NAME', role: 'reader' } as const;

/** The team API's operations, with a `DELETE` that needs a token. */
interface ISecuredOperations extends Omit<ITeamOperations, 'removeMember'> {
    removeMember: Omit<ITeamOperations['removeMember'], 'security'> & { security: 'bearer' };
}

const TEAM: IApiDefinition<
    'team',
    ISecuredOperations,
    NonNullable<typeof TEAM_API.endpoints>,
    'auto'
> = {
    ...TEAM_API,
    operations: {
        ...TEAM_API.operations,
        removeMember: { ...TEAM_API.operations.removeMember, security: [['bearer']] },
    },
    auth: { bearer: async ({ identity }) => (await tokenFor(identity, 'team')) ?? '' },
    securitySchemes: { bearer: { type: 'http', scheme: 'bearer' } },
};

const CLEAN_UP_AS = z.enum(['admin', 'limited']).optional().parse(process.env['CLEAN_UP_AS']);

const { test, expect } = createApiTest(
    { team: TEAM },
    {
        identities: defineIdentities(
            {
                admin: { token: staticToken('SECRET-ADMIN') },
                limited: { token: staticToken('SECRET-LIMITED') },
                visitor: {
                    // Too old at once, so everybody who needs it logs in again.
                    storageState: uiLogin(
                        async ({ page }) => {
                            await page
                                .context()
                                .addCookies([
                                    { name: 'login', value: String(Date.now()), url: URL_IN_USE },
                                ]);
                        },
                        { maxAge: 1 },
                    ),
                },
            },
            { defaultApiIdentity: 'admin' },
        ),
        cleanUp: CLEAN_UP_AS === undefined ? true : { identity: CLEAN_UP_AS },
    },
);

test('clients', async ({ api, apiAs }) => {
    const members = api.team.endpoint('/members');
    const { uuid } = await members.post(NEW_MEMBER);
    await api.team.endpoint('/members/{uuid}/notes').post(uuid, { text: 'one' });
    await apiAs('limited')
        .team.addMember({ body: NEW_MEMBER })
        .catch(() => undefined);
    await members.post.raw(NEW_MEMBER);
    const own = await members.post(NEW_MEMBER);
    await members.delete(own.uuid);
});

test('creates one', async ({ api }) => {
    await api.team.endpoint('/members').post(NEW_MEMBER);
});

test('nothing created', async ({ api }) => {
    expect((await api.team.endpoint('/members').post.raw({ name: 'refused' })).status).toBe(422);
});

test('fails', async ({ api }) => {
    await api.team.endpoint('/members').post(NEW_MEMBER);
    throw new Error('on purpose');
});

test('times out', async ({ api }) => {
    test.setTimeout(1_000);
    await api.team.endpoint('/members').post(NEW_MEMBER);
    await Promise.withResolvers<undefined>().promise;
});

test('never ends', async ({ api }) => {
    test.setTimeout(60_000);
    await api.team.endpoint('/members').post(NEW_MEMBER);
    process.stdout.write('CREATED\n');
    await Promise.withResolvers<undefined>().promise;
});

test('next run', async ({ api }) => {
    process.stdout.write(`LISTED ${String((await api.team.endpoint('/members').get()).total)}\n`);
});

test('the command', async ({ cleanUp }) => {
    await cleanUp.leftovers();
});

test('refused', async ({ apiAs }) => {
    await apiAs('limited').team.endpoint('/members').post(NEW_MEMBER);
});

test('page that moves on', async ({ page }) => {
    await page.goto('/');
    await page.getByRole('button', { name: 'Save and leave' }).click();
    await page.waitForURL('**/next');
});

test('page at another address', async ({ page }) => {
    await page.goto(URL_IN_USE.replace('127.0.0.1', 'localhost'));
    await page.getByRole('button', { name: 'Save', exact: true }).click();
    await expect(page.getByRole('status')).toHaveText('201');
});

test('page that is gone', async ({ page }) => {
    await page.goto(URL_IN_USE.replace('127.0.0.1', 'localhost'));
    await page.getByRole('button', { name: 'Save and leave' }).click();
    await page.waitForURL('**/next');
});

test('page with a mock', async ({ page }) => {
    await page.route('**/members', async (route) =>
        route.fulfill({ status: 201, json: { uuid: 'mocked' } }),
    );
    await page.goto('/');
    await page.getByRole('button', { name: 'Save', exact: true }).click();
    await expect(page.getByRole('status')).toHaveText('201');
});

test('page whose server is down', async ({ page }) => {
    await page.goto('/');
    await page.evaluate(async () => fetch('/stop', { method: 'POST' }));
    await page.getByRole('button', { name: 'Save', exact: true }).click();
    await expect(page.getByRole('status')).toHaveText('failed');
});

test('tracked by hand', async ({ request, cleanUp }) => {
    // Playwright's own `request` is not one of the clients, so nothing sees this.
    const response = await request.post('/members', { data: NEW_MEMBER });
    const { uuid } = z.object({ uuid: z.string() }).parse(await response.json());
    cleanUp.track('team', '/members', uuid);
    cleanUp.track('team', '/members/{uuid}/notes', { uuid, noteId: 77 });
    expect(() => {
        cleanUp.track('team', '/members/{uuid}/notes', 77);
    }).toThrow('needs uuid');
    expect(() => {
        cleanUp.track('team', '/members/{uuid}/notes', { uuid, noteId: 2 ** 53 });
    }).toThrow('Give it as text');
    expect(() => {
        // @ts-expect-error -- the settings have no DELETE
        cleanUp.track('team', '/settings', 1);
    }).toThrow('no DELETE');
});

test.describe('with a hook', () => {
    let uuid = '';
    test.beforeAll(async ({ api }) => {
        ({ uuid } = await api.team.endpoint('/members').post(NEW_MEMBER));
    });
    for (const name of ['first', 'second']) {
        test(`hook data in the ${name} test`, async ({ api }) => {
            expect((await api.team.endpoint('/members').get(uuid)).uuid).toBe(uuid);
        });
    }
});

test.describe('one of several hooks', () => {
    const contexts: APIRequestContext[] = [];
    for (const name of ['first', 'second', 'third']) {
        test.describe(name, () => {
            test.beforeAll(async ({ api, playwright }) => {
                await api.team.endpoint('/members').post(NEW_MEMBER);
                // Clean-up opens its connection when the hook has ended.
                const { request } = playwright;
                const open = request.newContext.bind(request);
                request.newContext = async (options) => {
                    request.newContext = open;
                    const context = await open(options);
                    contexts.push(context);
                    return context;
                };
            });
            test('runs', () => {
                expect(contexts.length).toBeGreaterThan(0);
            });
        });
    }
    test('counts', async () => {
        const states = await Promise.allSettled(
            contexts.map(async (context) => context.storageState()),
        );
        const open = states.filter(({ status }) => status === 'fulfilled');
        process.stdout.write(`OPEN ${String(open.length)}\n`);
    });
});

for (const [tenant, use] of Object.entries({
    a: { extraHTTPHeaders: { 'x-tenant': 'a' } },
    b: { extraHTTPHeaders: { 'x-tenant': 'b' } },
    c: { contextOptions: { extraHTTPHeaders: { 'x-tenant': 'c' } } },
})) {
    test.describe(`hook of tenant ${tenant}`, () => {
        test.use(use);
        test.beforeAll(async ({ api }) => {
            await api.team.endpoint('/members').post(NEW_MEMBER);
        });
        test('runs', () => {
            expect(tenant).not.toBe('');
        });
    });
}

for (const name of ['first', 'second']) {
    test.describe(`the ${name} hook with a login`, () => {
        test.beforeAll(async ({ apiAs }) => {
            await apiAs('visitor').team.endpoint('/members').post(NEW_MEMBER);
        });
        test('runs', () => {
            expect(name).not.toBe('');
        });
    });
}
