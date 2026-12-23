import { afterEach, beforeEach, describe, expect, test } from 'bun:test';
import { chmod, mkdir, mkdtemp, readdir, realpath, stat, symlink } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expectedMode } from '../../lib/testing/expected-mode.ts';
import { rejectionOf } from '../../lib/testing/rejection-of.ts';
import { preparePrivateDirectory } from './private-files.ts';
import { removeFolder } from '../../lib/testing/remove-folder.ts';

// Directory links are junctions on Windows, which need no privilege. Elsewhere the type is ignored.

let root = '';
let project = '';
let outside = '';
const CWD = process.cwd();

beforeEach(async () => {
    // The real path, as `process.cwd()` reports it.
    root = await realpath(await mkdtemp(join(tmpdir(), 'pb auth boundary-')));
    project = join(root, 'project');
    outside = join(root, 'outside');
    await mkdir(join(project, 'playwright'), { recursive: true });
    await mkdir(outside);
    await chmod(outside, 0o755);
    process.chdir(project);
});
afterEach(async () => {
    process.chdir(CWD);
    await removeFolder(root);
});

/** Asserts that nothing was written to, or changed on, the directory that a link points to. */
async function expectUntouched(): Promise<void> {
    expect(await readdir(outside)).toEqual([]);
    expect((await stat(outside)).mode & 0o777).toBe(expectedMode(0o755));
}

describe('identities directory write boundary', () => {
    for (const folder of ['tokens', 'state']) {
        test(`${folder}: refuses a symlinked ancestor inside the project`, async () => {
            await removeFolder(join(project, 'playwright'));
            await symlink(outside, join(project, 'playwright'), 'junction');
            for (const directory of ['playwright/.auth', join(project, 'playwright', '.auth')]) {
                expect(await rejectionOf(preparePrivateDirectory(directory, folder))).toContain(
                    'symbolic link',
                );
            }
            await expectUntouched();
        });

        test(`${folder}: refuses a symlinked identities directory`, async () => {
            await symlink(outside, join(project, 'playwright', '.auth'), 'junction');
            expect(
                await rejectionOf(preparePrivateDirectory('playwright/.auth', folder)),
            ).toContain('symbolic link');
            await expectUntouched();
        });

        test(`${folder}: refuses a symlinked folder of its own`, async () => {
            await preparePrivateDirectory('playwright/.auth', 'other');
            await removeFolder(join(project, 'playwright/.auth/other'));
            await symlink(outside, join(project, 'playwright', '.auth', folder), 'junction');
            expect(
                await rejectionOf(preparePrivateDirectory('playwright/.auth', folder)),
            ).toContain('symbolic link');
            await expectUntouched();
        });
    }

    test('outside the project, refuses a directory that is itself a link', async () => {
        const link = join(root, 'link');
        await symlink(outside, link, 'junction');
        expect(await rejectionOf(preparePrivateDirectory(link, 'tokens'))).toContain(
            'symbolic link',
        );
        await expectUntouched();
    });

    test('outside the project, an explicit path may have symlinked parents', async () => {
        await symlink(outside, join(root, 'shared'), 'junction');
        await preparePrivateDirectory(join(root, 'shared', 'auth'), 'tokens');
        expect(await readdir(join(outside, 'auth'))).toContain('tokens');
    });
});
