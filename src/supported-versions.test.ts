import { expect, test } from 'bun:test';
import { globSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { MINIMUM_NODE_VERSION } from './lib/node-version.ts';

const ROOT = path.resolve(import.meta.dir, '..');
const read = (file: string): string => readFileSync(path.join(ROOT, file), 'utf8');
/** A file that states the lowest Node in words. */
const NODE_PROSE = [
    'README.md',
    'CONTRIBUTING.md',
    'templates/api/docs/api-schema/README.md',
    'src/api/index.ts',
    ...globSync('docs/*.md', { cwd: ROOT }),
];

test('every page names the lowest Node that package.json allows', () => {
    const stated = NODE_PROSE.flatMap((file) =>
        [...read(file).matchAll(/Node(?:\.js)?\s+(\d+\.\d+)(?:\s+or\s+newer|\+)/gu)].map(
            (match) => `${file}: ${String(match[1])}`,
        ),
    );
    expect(stated.length).toBeGreaterThan(0);
    expect(stated.filter((entry) => !entry.endsWith(`: ${MINIMUM_NODE_VERSION}`))).toEqual([]);
    expect(read('.github/workflows/ci.yml')).toContain(`node: ${MINIMUM_NODE_VERSION}.0\n`);
    expect(read('templates/base/package.json')).toContain(
        `"@types/node": "^${MINIMUM_NODE_VERSION}.0"`,
    );
});

test('the support table names the lowest and the developed version of each package', () => {
    const manifest = JSON.parse(read('package.json')) as Readonly<
        Record<'peerDependencies' | 'devDependencies', Readonly<Record<string, string>>>
    >;
    const rows = read('docs/stability.md').split('\n');
    const versions = { ...manifest.peerDependencies, typescript: undefined };
    for (const name of Object.keys(versions)) {
        const row = rows.find((line) => line.startsWith('|') && line.includes(`\`${name}\``)) ?? '';
        const lowest = manifest.peerDependencies[name]?.replace(/^\^/u, '').replace(/\.0$/u, '');
        if (lowest !== undefined) {
            expect(row.split('|')[2]).toContain(lowest);
        }
    }
    for (const name of ['TypeScript', '`@playwright/test`', '`@axe-core/playwright`', '`zod`']) {
        const row = rows.find((line) => line.startsWith(`| ${name}`)) ?? '';
        const developed = manifest.devDependencies[name.replaceAll('`', '').toLowerCase()];
        expect(row.split('|')[3]).toContain(String(developed));
    }
});
