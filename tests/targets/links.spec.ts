import { definePage, LinkTests } from '../../src/pom/index.ts';
import { expect, test } from './harness/fixtures.ts';
import { TARGETS } from './harness/manifest/index.ts';
import { servedPath } from './harness/server.ts';

const HOME = servedPath(TARGETS.adminlte, 'dist/index.html');
const TABLES = servedPath(TARGETS.adminlte, 'dist/tables/data.html');

test('the links of a real dashboard: what is there passes, and the rest is named', async ({
    web,
    request,
}) => {
    const pages = {
        HomePage: class extends definePage({ path: HOME, sections: {} }) {},
        TablesPage: class extends definePage({ path: TABLES, sections: {} }) {},
    };
    const [links] = LinkTests.all(pages, {});
    const found = (await links?.collect({ web })) ?? [];
    // Only a few of its pages are kept for these tests, so most of its menu leads nowhere.
    const statuses = await Promise.all(
        found.map(async ({ address }) => (await request.get(address)).status()),
    );
    const missing = statuses.filter((status) => status === 404);

    const problem = await links?.expectToWork(found).then(
        () => '',
        (error: unknown) => String(error),
    );

    expect(found.length).toBeGreaterThan(20);
    expect(missing.length).toBeLessThan(found.length);
    expect(problem?.match(/which answers 404/gu) ?? []).toHaveLength(missing.length);
});
