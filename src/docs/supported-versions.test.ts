import { expect, test } from 'bun:test';
import { globSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { MINIMUM_NODE_VERSION } from '../lib/process/index.ts';

const ROOT = path.resolve(import.meta.dir, '../..');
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

test('the support table names the lowest version and every tested version', () => {
    const manifest = JSON.parse(read('package.json')) as Readonly<
        Record<'peerDependencies' | 'devDependencies', Readonly<Record<string, string>>>
    >;
    const rows = read('docs/stability.md').split('\n');
    for (const [name, range] of Object.entries(manifest.peerDependencies)) {
        const row = rows.find((line) => line.startsWith('|') && line.includes(`\`${name}\``)) ?? '';
        const [lowest = ''] = range.split(' || ');
        expect(row.split('|')[2]).toContain(lowest.replace(/^\^/u, '').replace(/\.0$/u, ''));
    }

    const compatibility = read('tests/compatibility.ts');
    const found = (text: string, pattern: RegExp): string[] =>
        [...text.matchAll(pattern)].map((match) => String(match[1]));
    const lowestAndDeveloped = (name: string): string[] => [
        String(manifest.peerDependencies[name]).replace(/^\^| .*$/gu, ''),
        String(manifest.devDependencies[name]),
    ];
    const tested = {
        'Node.js': found(read('.github/workflows/ci.yml'), /node: (\d+(?:\.\d+)?)\.[x\d]+$/gmu),
        TypeScript: ['typescript', 'typescript6'].map((name) =>
            String(manifest.devDependencies[name]).replace('npm:typescript@', ''),
        ),
        '`@playwright/test`': [
            ...lowestAndDeveloped('@playwright/test'),
            ...found(compatibility, /NEWER_PLAYWRIGHT_FLOOR = '([\d.]+)'/gu),
        ],
        '`@axe-core/playwright`': lowestAndDeveloped('@axe-core/playwright'),
        '`lighthouse`': lowestAndDeveloped('lighthouse'),
        '`zod`': lowestAndDeveloped('zod'),
        '`graphql`': lowestAndDeveloped('graphql'),
        pnpm: found(compatibility, /tool: 'pnpm@(\d+)/gu),
        Yarn: found(compatibility, /tool: '(?:yarn|@yarnpkg\/cli-dist)@(\d+\.\d+)/gu),
    };
    for (const [name, versions] of Object.entries(tested)) {
        const cell = rows.find((line) => line.startsWith(`| ${name}`))?.split('|')[3] ?? '';
        const stated = found(cell, /(\d+(?:\.\d+)*)/gu);
        expect({ name, versions: stated }).toEqual({
            name,
            versions: [...new Set(versions)].toSorted(Bun.semver.order),
        });
    }
});
