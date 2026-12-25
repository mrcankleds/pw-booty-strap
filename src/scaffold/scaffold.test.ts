import { afterEach, beforeEach, describe, expect, spyOn, test } from 'bun:test';
import * as fsPromises from 'node:fs/promises';
import { mkdir, mkdtemp, readdir, readFile, symlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { OptionsError, resolveOptions } from './options.ts';
import { ConflictError, planProject, scaffoldProject } from './scaffold.ts';
import { removeFolder } from '../lib/testing/remove-folder.ts';

/** Resolves with the reason a promise rejected, or `undefined` if it fulfilled. */
const rejection = async (promise: Promise<unknown>): Promise<unknown> =>
    promise.then(
        () => undefined,
        (error: unknown) => error,
    );

/**
 * Makes creating files below a folder fail. Permissions are not used, because Windows ignores them
 * on folders and an administrator bypasses them.
 */
const denyFilesIn = (folder: string) => {
    const original = fsPromises.open;
    return spyOn(fsPromises, 'open').mockImplementation(async (file, ...rest) => {
        if (String(file).startsWith(folder + path.sep)) {
            throw Object.assign(new Error('EACCES: permission denied'), { code: 'EACCES' });
        }
        return original(file, ...rest);
    });
};

let workDir = '';
beforeEach(async () => {
    workDir = await mkdtemp(path.join(tmpdir(), 'pw-bootstrap-'));
});
afterEach(async () => {
    await removeFolder(workDir);
});

describe('scaffoldProject', () => {
    test('writes a project into a new directory with spaces in its path', async () => {
        const target = path.join(workDir, 'my new project');
        const result = await scaffoldProject(resolveOptions({ targetDir: target }));
        expect(result.files).toContain('tests/example.spec.ts');
        expect(result.files).toContain('.gitignore');
        const pkg: unknown = JSON.parse(await readFile(path.join(target, 'package.json'), 'utf8'));
        expect(pkg).toMatchObject({ name: 'my-new-project' });
    });

    test('refuses to overwrite and writes nothing on conflict', async () => {
        const existing = path.join(workDir, 'playwright.config.js');
        await writeFile(existing, '// mine\n');

        const error = await rejection(scaffoldProject(resolveOptions({ targetDir: workDir })));
        expect(error).toBeInstanceOf(ConflictError);
        expect(await readFile(existing, 'utf8')).toBe('// mine\n');
        expect(
            await rejection(readFile(path.join(workDir, 'package.json'), 'utf8')),
        ).toBeInstanceOf(Error);
    });

    test('re-running is safe: the second run conflicts and changes nothing', async () => {
        const options = resolveOptions({ targetDir: workDir });
        await scaffoldProject(options);
        const before = await readFile(path.join(workDir, 'package.json'), 'utf8');
        expect(await rejection(scaffoldProject(options))).toBeInstanceOf(ConflictError);
        expect(await readFile(path.join(workDir, 'package.json'), 'utf8')).toBe(before);
    });
});

describe('advice about a conflict', () => {
    test('a folder with a project is pointed to a new folder or to add', async () => {
        await writeFile(path.join(workDir, 'package.json'), '{}');
        const error = await rejection(planProject(resolveOptions({ targetDir: workDir })));
        expect(String(error)).toContain('pw-booty-strap e2e');
        expect(String(error)).toContain('pw-booty-strap add pom');
        expect(String(error)).not.toContain('move/rename');
    });

    test('any other folder is told to choose another one', async () => {
        await writeFile(path.join(workDir, 'tsconfig.json'), '{}');
        const error = await rejection(planProject(resolveOptions({ targetDir: workDir })));
        expect(String(error)).toContain('Choose an empty or new directory');
    });
});

describe('symlinked or non-directory parents', () => {
    test('a symlinked tests directory is a conflict, in plan and in scaffold', async () => {
        const target = path.join(workDir, 'project');
        const outside = path.join(workDir, 'outside');
        await mkdir(target);
        await mkdir(outside);
        await symlink(outside, path.join(target, 'tests'), 'junction');

        const options = resolveOptions({ targetDir: target });
        const planned = await rejection(planProject(options));
        expect(planned).toBeInstanceOf(ConflictError);
        expect(planned).toMatchObject({ conflicts: ['tests'] });
        expect(String(planned)).toContain(
            '- tests (a link or a file, where a real folder is needed)',
        );
        expect(await rejection(scaffoldProject(options))).toBeInstanceOf(ConflictError);
        expect(await readdir(outside)).toEqual([]);
        expect(await readdir(target)).toEqual(['tests']);
    });

    test('a file where a directory is needed is a conflict', async () => {
        await writeFile(path.join(workDir, 'tests'), 'not a directory');
        const error = await rejection(planProject(resolveOptions({ targetDir: workDir })));
        expect(error).toMatchObject({ conflicts: ['tests'] });
    });

    test('a target that is itself a symlink to a directory is allowed', async () => {
        const real = path.join(workDir, 'real');
        const link = path.join(workDir, 'link');
        await mkdir(real);
        await symlink(real, link, 'junction');
        await scaffoldProject(resolveOptions({ targetDir: link }));
        expect(await readdir(real)).toContain('package.json');
    });

    test('a target that is a link to nothing is named, in plan and in scaffold', async () => {
        const link = path.join(workDir, 'link');
        await symlink(path.join(workDir, 'gone'), link, 'junction');
        const options = resolveOptions({ targetDir: link });
        for (const attempt of [planProject(options), scaffoldProject(options)]) {
            const error = await rejection(attempt);
            expect(error).toBeInstanceOf(OptionsError);
            expect(String(error)).toContain(`${link} is a symbolic link that leads nowhere.`);
        }
        expect(await readdir(workDir)).toEqual(['link']);
    });
});

describe('failure part-way through writing', () => {
    test('removes what this run created and keeps what was already there', async () => {
        const tests = path.join(workDir, 'tests');
        await mkdir(tests);
        await writeFile(path.join(workDir, 'keep.txt'), 'mine');
        const open = denyFilesIn(tests);
        try {
            const options = resolveOptions({ targetDir: workDir, api: true });
            const error = await rejection(scaffoldProject(options));
            expect(error).toMatchObject({ code: 'EACCES' });
        } finally {
            open.mockRestore();
        }
        expect((await readdir(workDir)).sort()).toEqual(['keep.txt', 'tests']);
        expect(await readdir(tests)).toEqual([]);
    });

    test('a failed cleanup does not hide the original error', async () => {
        const tests = path.join(workDir, 'tests');
        await mkdir(tests);
        const open = denyFilesIn(tests);
        const unlink = spyOn(fsPromises, 'unlink').mockRejectedValue(new Error('cleanup failed'));
        try {
            const options = resolveOptions({ targetDir: workDir, api: true });
            const error = await rejection(scaffoldProject(options));
            expect(error).toMatchObject({ code: 'EACCES' });
            expect(unlink).toHaveBeenCalled();
        } finally {
            unlink.mockRestore();
            open.mockRestore();
        }
    });

    test('removes a file that was only partly written', async () => {
        const target = path.join(workDir, 'new');
        const original = fsPromises.writeFile;
        const write = spyOn(fsPromises, 'writeFile').mockImplementation(
            async (file, _content, options) => {
                await original(file, 'partial', options);
                throw Object.assign(new Error('disk full'), { code: 'ENOSPC' });
            },
        );
        try {
            const error = await rejection(scaffoldProject(resolveOptions({ targetDir: target })));
            expect(error).toMatchObject({ code: 'ENOSPC' });
        } finally {
            write.mockRestore();
        }
        expect(await readdir(workDir)).toEqual([]);
    });
});
