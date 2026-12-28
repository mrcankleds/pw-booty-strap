import { existsSync } from 'node:fs';
import { mkdtemp, readFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { removeFolder } from '../../src/lib/testing/remove-folder.ts';
import { definePage, PageReader } from '../../src/pom/index.ts';
import { apgPath } from './harness/aria.ts';
import { expect, test } from './harness/fixtures.ts';

test.use({
    // The harness closes only the test's own window to the outside. This leads nowhere, for both.
    proxy: { server: 'http://127.0.0.1:1', bypass: '127.0.0.1,localhost' },
    // A saved login that makes no difference to these pages, as on the public pages of a shop.
    storageState: {
        cookies: ['127.0.0.1', 'localhost'].map((domain) => ({
            name: 'session',
            value: 'sam',
            domain,
            path: '/',
            expires: -1,
            httpOnly: true,
            secure: false,
            sameSite: 'Lax',
        })),
        origins: [],
    },
});

for (const path of [
    apgPath('table', 'sortable-table'),
    apgPath('tabs', 'tabs-automatic'),
    apgPath('accordion', 'accordion'),
]) {
    test(`${path} is seen to be open to everybody`, async ({ web }) => {
        class RealPage extends definePage({
            path,
            sections: {
                content: {
                    title: (root) => root.getByRole('heading', { level: 1 }),
                    button: (root) => root.getByRole('button'),
                    tab: (root) => root.getByRole('tab'),
                    table: (root) => root.getByRole('table'),
                    link: (root) => root.getByRole('link'),
                },
            },
        }) {}
        const results = await mkdtemp(join(tmpdir(), 'pb-open-'));
        try {
            const [reader] = PageReader.all({ RealPage }, {}, results);
            await reader?.visit({ web });
            await reader?.visitSignedOut({ web });

            const file = join(results, 'RealPage.signed-out.json');
            expect(existsSync(file)).toBe(true);
            expect(JSON.parse(await readFile(file, 'utf8'))).toEqual({ needsSignIn: false });
        } finally {
            await removeFolder(results);
        }
    });
}
