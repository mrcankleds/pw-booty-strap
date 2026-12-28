import { definePage, PageTests } from '../../src/pom/index.ts';
import { apgPath } from './harness/aria.ts';
import { expect, test } from './harness/fixtures.ts';
import { TARGETS } from './harness/manifest/index.ts';
import { libraryPage, servedPath } from './harness/server.ts';

/** The generated test of a small screen, for a real page. */
function testsOf(path: string) {
    class RealPage extends definePage({ path, sections: {} }) {}
    return new PageTests('RealPage', RealPage);
}

test.describe('small screens', () => {
    for (const path of [
        servedPath(TARGETS.adminlte, 'dist/tables/data.html'),
        libraryPage('mui'),
    ]) {
        test(`${path} fits, although it is a crowded page`, async ({ web }) => {
            const tests = testsOf(path);

            await tests.expectFitsSmallScreen(await tests.open({ web }));
        });
    }

    for (const [path, reason] of [
        [apgPath('table', 'sortable-table'), 'table.sortable sticks out by'],
        [libraryPage('ag-grid'), 'div#stock sticks out by'],
    ] as const) {
        test(`${path} scrolls sideways, because of its table`, async ({ web }) => {
            const tests = testsOf(path);
            const page = await tests.open({ web });

            await expect(tests.expectFitsSmallScreen(page)).rejects.toThrow(reason);
        });
    }
});
