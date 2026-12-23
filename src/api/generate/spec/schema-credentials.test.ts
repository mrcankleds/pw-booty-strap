import { afterEach, beforeEach, describe, expect, test } from 'bun:test';
import { mkdtemp, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { TSchemaSetting } from '../../../define-config.ts';
import { rejectionOf } from '../../../lib/testing/rejection-of.ts';
import { removeFolder } from '../../../lib/testing/remove-folder.ts';
import { parseApiSettings, type IResolvedApiConfig } from '../../config.ts';
import { SchemaAccessError } from './bundle/index.ts';
import { schemaCredentials } from './schema-credentials.ts';

/** Two modules and not the index, which also loads fixtures that only Playwright can run. */
const DEFINE = new URL('../../../auth/define.ts', import.meta.url).href;
const PROVIDERS = new URL('../../../auth/providers/simple/index.ts', import.meta.url).href;
const URL_OF_SCHEMA = 'https://api.example.com/openapi.json';

let project = '';
beforeEach(async () => {
    project = await mkdtemp(join(tmpdir(), 'pb-credentials-'));
});
afterEach(async () => {
    await removeFolder(project);
});

/** An online run in the project. */
function options(offline = false): { cwd: string; offline: boolean } {
    return { cwd: project, offline };
}

/** The settings of one API, `shop`, with this schema. */
function shopWith(schema: TSchemaSetting): IResolvedApiConfig['api'] {
    return parseApiSettings({ api: { shop: { schema } } }).api;
}

/** Writes an identities file and returns its path. */
async function identitiesFile(
    source = `import { defineIdentities, env } from '${DEFINE}';
import { basicCredentials, staticToken } from '${PROVIDERS}';
export const IDENTITIES = defineIdentities({
    main: { token: staticToken('main-token') },
    named: { token: staticToken('main-token'), credentials: { shop: staticToken('shop-token') } },
    basic: { token: basicCredentials({ username: 'ann', password: 'pw' }) },
    unset: { token: staticToken(env('PB_TEST_NEVER_SET')) },
    browser: {},
});
`,
): Promise<string> {
    const file = join(project, 'identities.ts');
    await writeFile(file, source);
    return file;
}

describe('schemaCredentials', () => {
    test.each([
        ['main', undefined, 'Authorization', 'Bearer main-token'],
        ['named', undefined, 'Authorization', 'Bearer shop-token'],
        ['basic', undefined, 'Authorization', `Basic ${btoa('ann:pw')}`],
        ['main', 'X-API-Key', 'X-API-Key', 'main-token'],
    ])('%s with the header %p sends %s: %s', async (identity, header, name, value) => {
        const apis = shopWith({ url: URL_OF_SCHEMA, identity, header });
        const found = (await schemaCredentials(apis, await identitiesFile(), options())).get(
            'shop',
        );
        expect(found?.header).toBe(name);
        expect(await found?.read()).toBe(value);
    });

    test('loads no identities when every schema is public, or nothing is downloaded', async () => {
        const file = await identitiesFile("throw new Error('loaded');");
        expect((await schemaCredentials(shopWith(URL_OF_SCHEMA), file, options())).size).toBe(0);
        const privateApi = shopWith({ url: URL_OF_SCHEMA, identity: 'main' });
        expect((await schemaCredentials(privateApi, file, options(true))).size).toBe(0);
    });

    test.each([
        ['nobody', /Unknown identity "nobody"/u],
        ['browser', /has no token to download the "shop" schema/u],
    ])('refuses the identity %s before downloading', async (identity, message) => {
        const apis = shopWith({ url: URL_OF_SCHEMA, identity });
        const file = await identitiesFile();
        expect(await rejectionOf(schemaCredentials(apis, file, options()))).toMatch(message);
    });

    test('explains a missing or unsuitable identities file', async () => {
        const apis = shopWith({ url: URL_OF_SCHEMA, identity: 'main' });
        expect(await rejectionOf(schemaCredentials(apis, undefined, options()))).toContain(
            'there is no tests/auth/identities.ts',
        );
        const file = await identitiesFile('export const PEOPLE = {};');
        expect(await rejectionOf(schemaCredentials(apis, file, options()))).toContain(
            'identities.ts must export IDENTITIES',
        );
    });

    test('a token that is not available is an access problem, so no snapshot replaces it', async () => {
        const apis = shopWith({ url: URL_OF_SCHEMA, identity: 'unset' });
        const found = (await schemaCredentials(apis, await identitiesFile(), options())).get(
            'shop',
        );
        const error: unknown = await found?.read().catch((reason: unknown) => reason);
        expect(error).toBeInstanceOf(SchemaAccessError);
        expect(String(error)).toContain('Missing environment variable PB_TEST_NEVER_SET');
    });
});
