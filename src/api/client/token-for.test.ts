import { afterAll, describe, expect, test } from 'bun:test';
import { mkdtemp } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { defineIdentities } from '../../auth/define.ts';
import { staticToken } from '../../auth/providers/simple/index.ts';
import { IdentityManager } from '../../auth/runtime/IdentityManager.ts';
import { hasTokenFor, tokenFor } from './token-for.ts';
import { removeFolder } from '../../lib/testing/remove-folder.ts';

const DIRECTORY = await mkdtemp(join(tmpdir(), 'pb-token-for-'));
afterAll(async () => {
    await removeFolder(DIRECTORY);
});

const MANAGER = new IdentityManager(
    defineIdentities(
        {
            main: { token: staticToken('main') },
            named: {
                credentials: { shop: staticToken('shop'), delivery: staticToken('delivery') },
            },
            both: { token: staticToken('main'), credentials: { shop: staticToken('shop') } },
            guest: {},
        },
        { directory: join(DIRECTORY, 'auth') },
    ),
);

describe('tokenFor', () => {
    test.each([
        ['main', 'shop', 'main'],
        ['named', 'shop', 'shop'],
        ['named', 'delivery', 'delivery'],
        ['named', 'billing', ''],
        ['both', 'shop', 'shop'],
        ['both', 'delivery', 'main'],
        ['guest', 'shop', ''],
    ] as const)('%s calling %s sends %p', async (name, api, expected) => {
        const identity = MANAGER.handle(name);

        expect(await tokenFor(identity, api)).toBe(expected);
        expect(hasTokenFor(identity, api)).toBe(expected !== '');
    });

    test('nobody has no token', async () => {
        expect(await tokenFor(undefined, 'shop')).toBeUndefined();
    });
});
