import { afterEach, beforeEach, expect, test } from 'bun:test';
import { mkdir, mkdtemp, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { removeFolder } from '../../lib/testing/remove-folder.ts';
import { findLinter } from './find-linter.ts';

let root = '';
let project = '';
beforeEach(async () => {
    root = await mkdtemp(path.join(tmpdir(), 'pb linter '));
    project = path.join(root, 'packages', 'e2e');
    // The search ends at the root of the repository, so it never leaves the test's folder.
    await mkdir(path.join(root, '.git'));
    await mkdir(project, { recursive: true });
});
afterEach(async () => {
    await removeFolder(root);
});

test.each([
    ['eslint.config.js', '', 'eslint'],
    ['eslint.config.mts', '', 'eslint'],
    ['.eslintrc', '{}', 'old-eslint'],
    ['.eslintrc.json', '{}', 'old-eslint'],
    ['package.json', '{ "eslintConfig": {} }', 'old-eslint'],
    ['biome.json', '{}', 'biome'],
    ['biome.jsonc', '{ "linter": { "enabled": true } }', 'biome'],
    ['.oxlintrc.json', '{}', 'oxlint'],
] as const)('finds %s in the project and above it', async (name, text, kind) => {
    for (const folder of [root, project]) {
        const file = path.join(folder, name);
        await writeFile(file, text);
        expect(await findLinter(project)).toEqual({ kind, file, text });
    }
});

test.each([
    ['.prettierrc', '{}'],
    ['package.json', '{ "prettier": {} }'],
    ['biome.json', '{ "linter": { "enabled": false }, "formatter": { "enabled": true } }'],
])('takes %s for a formatter: %s', async (name, text) => {
    await writeFile(path.join(project, name), text);
    expect(await findLinter(project)).toBeUndefined();
});

test('does not look above the repository', async () => {
    await writeFile(path.join(root, 'eslint.config.js'), '');
    await mkdir(path.join(project, '.git'));
    expect(await findLinter(project)).toBeUndefined();
});

test('prefers the config that ESLint reads to an old one beside it', async () => {
    await writeFile(path.join(project, '.eslintrc.json'), '{}');
    await writeFile(path.join(project, 'eslint.config.js'), '');
    expect((await findLinter(project))?.kind).toBe('eslint');
});
