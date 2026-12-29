import { afterEach, beforeEach, expect, test } from 'bun:test';
import { mkdtemp, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { commandText } from '../../lib/process/index.ts';
import { removeFolder } from '../../lib/testing/remove-folder.ts';
import { addExactCommand, workspaceRootFlags } from './package-manager.ts';

let dir = '';
beforeEach(async () => {
    dir = await mkdtemp(path.join(tmpdir(), 'pb-manager-'));
});
afterEach(async () => {
    await removeFolder(dir);
});

const WORKSPACE = { workspaces: ['apps/*'] };

test.each([
    ['pnpm', 'pnpm-workspace.yaml', {}, ['--workspace-root']],
    ['pnpm', undefined, WORKSPACE, []],
    ['yarn', undefined, WORKSPACE, ['--ignore-workspace-root-check']],
    ['yarn', undefined, {}, []],
    // Yarn 2 and later do not know the flag.
    ['yarn', '.yarnrc.yml', WORKSPACE, []],
    ['yarn', undefined, { ...WORKSPACE, packageManager: 'yarn@4.12.0' }, []],
    [
        'yarn',
        undefined,
        { ...WORKSPACE, packageManager: 'yarn@1.22.22' },
        ['--ignore-workspace-root-check'],
    ],
    ['npm', undefined, WORKSPACE, []],
    ['bun', undefined, WORKSPACE, []],
] as const)('%s with the file %s and %j needs %j', async (manager, file, manifest, flags) => {
    if (file !== undefined) {
        await writeFile(path.join(dir, file), '');
    }
    expect(workspaceRootFlags(manager, dir, manifest)).toEqual([...flags]);
});

test('the flags come before the packages', () => {
    const command = addExactCommand('pnpm', [['zod', '^4.0.0']], ['--workspace-root']);
    expect(command.slice(-2)).toEqual(['--workspace-root', 'zod@^4.0.0']);
    expect(commandText(command)).toBe(
        'pnpm add --save-dev --save-exact --workspace-root "zod@^4.0.0"',
    );
});
