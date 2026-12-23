// Lock files left behind by killed processes, with real child processes.

import { afterAll, beforeAll, describe, expect, spyOn, test } from 'bun:test';
import * as fs from 'node:fs/promises';
import { mkdtemp, readdir, readFile, stat, utimes, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { expectedMode } from '../../lib/testing/expected-mode.ts';
import { rejectionOf } from '../../lib/testing/rejection-of.ts';
import { acquireLock, takeoverClaimPath, type ILockOptions } from './file-lock.ts';
import { removeFolder } from '../../lib/testing/remove-folder.ts';

/** The module under test, as the children import it. */
const MODULE = JSON.stringify(pathToFileURL(join(import.meta.dir, 'file-lock.ts')).href);

/** Takes the lock named on the command line, then holds it or records a short critical section. */
const CHILD = `
import { appendFileSync, writeSync } from 'node:fs';
import { acquireLock } from ${MODULE};
const [, , lock, record] = process.argv;
const release = await acquireLock(lock, {
    staleAfter: 60_000,
    timeout: 10_000,
    clock: Date.now,
    log: { debug: () => undefined, warn: () => undefined },
    label: 'thing',
});
if (record === undefined) {
    writeSync(1, 'locked');
    setInterval(() => undefined, 1000);
} else {
    appendFileSync(record, 'in ' + process.pid + '\\n');
    await new Promise((done) => setTimeout(done, 20));
    appendFileSync(record, 'out ' + process.pid + '\\n');
    await release();
}
`;

/**
 * Takes the lock, but is killed while the marker is being written: with nothing, half of it or all
 * of it on disk, according to the last argument.
 */
const KILLED_WRITER = `
import { writeSync } from 'node:fs';
import { open, unlink } from 'node:fs/promises';
import { acquireLock } from ${MODULE};
const [, , lock, part] = process.argv;
const probe = await open(lock + '.probe', 'wx');
const handles = Object.getPrototypeOf(probe);
await probe.close();
await unlink(lock + '.probe');
const write = handles.writeFile;
handles.writeFile = async function (text) {
    await write.call(this, text.slice(0, Math.floor(text.length * Number(part))));
    writeSync(1, 'written');
    process.kill(process.pid, 'SIGKILL');
    await new Promise(() => undefined);
};
await acquireLock(lock, {
    staleAfter: 60_000,
    timeout: 10_000,
    clock: Date.now,
    log: { debug: () => undefined, warn: () => undefined },
    label: 'thing',
});
`;

const WARNINGS: string[] = [];
let root = '';
let script = '';
let writer = '';
let count = 0;

beforeAll(async () => {
    root = await mkdtemp(join(tmpdir(), 'pb-takeover-'));
    script = join(root, 'child.ts');
    await writeFile(script, CHILD);
    writer = join(root, 'killed-writer.ts');
    await writeFile(writer, KILLED_WRITER);
});
afterAll(async () => {
    await removeFolder(root);
});

/** A lock path that no other test uses. */
function lockPath(): string {
    count += 1;
    return join(root, `${String(count)}.lock`);
}

/** Lock options whose time limit is far longer than the test. */
function options(overrides: Partial<ILockOptions> = {}): ILockOptions {
    return {
        staleAfter: 60_000,
        timeout: 3000,
        clock: Date.now,
        log: { debug: () => undefined, warn: (message) => WARNINGS.push(message) },
        label: 'thing',
        ...overrides,
    };
}

/** Starts a process that takes the lock, then kills it outright. */
async function killedHolder(path: string): Promise<string> {
    const child = Bun.spawn([process.execPath, script, path], { stdout: 'pipe' });
    const reader = child.stdout.getReader();
    await reader.read();
    child.kill('SIGKILL');
    await child.exited;
    return readFile(path, 'utf8');
}

/** The lock text of a killed holder, with fields replaced. */
async function forgedLock(path: string, changes: Record<string, unknown>): Promise<void> {
    const parsed: unknown = JSON.parse(await killedHolder(path));
    await writeFile(path, JSON.stringify({ ...Object(parsed), ...changes }));
}

/** Runs several contenders and checks that their critical sections never overlap. */
async function expectExclusive(path: string, contenders: number): Promise<void> {
    const record = `${path}.record`;
    const codes = await Promise.all(
        Array.from(
            { length: contenders },
            async () => Bun.spawn([process.execPath, script, path, record]).exited,
        ),
    );
    expect(codes).toEqual(codes.map(() => 0));
    const lines = (await readFile(record, 'utf8')).trim().split('\n');
    expect(lines).toHaveLength(contenders * 2);
    for (let index = 0; index < lines.length; index += 2) {
        expect(lines[index + 1]).toBe(lines[index]?.replace('in', 'out') ?? '');
    }
}

describe('a lock left by a killed process', () => {
    test('is taken over at once', async () => {
        const path = lockPath();
        await killedHolder(path);
        const started = Date.now();
        const release = await acquireLock(path, options());
        expect(Date.now() - started).toBeLessThan(1000);
        await release();
    });

    test('is taken over by one process at a time', async () => {
        for (let round = 0; round < 3; round += 1) {
            const path = lockPath();
            await killedHolder(path);
            await expectExclusive(path, 6);
        }
    }, 20_000);

    test('is taken over after a claimant was killed too', async () => {
        const path = lockPath();
        const dead = await killedHolder(path);
        const { mtimeMs } = await stat(path);
        await writeFile(takeoverClaimPath(path, { text: dead, mtimeMs }), dead);
        await expectExclusive(path, 4);
    });

    test.each([
        ['on another host', { host: 'another-host' }],
        ['with an unusable process id', { pid: -1 }],
    ])('waits for the time limit when the lock is %s', async (_name, changes) => {
        const path = lockPath();
        await forgedLock(path, changes);
        expect(await rejectionOf(acquireLock(path, options({ timeout: 100 })))).toContain(
            'Timed out',
        );
        const old = new Date(Date.now() - 120_000);
        await utimes(path, old, old);
        const release = await acquireLock(path, options());
        await release();
    });

    test('an old-format lock waits for the time limit', async () => {
        const path = lockPath();
        await writeFile(path, '999999999.6f9c1c1e-0000-4000-8000-000000000000');
        expect(await rejectionOf(acquireLock(path, options({ timeout: 100 })))).toContain(
            'Timed out',
        );
    });

    test('a process that may not be signalled still exists', async () => {
        const path = lockPath();
        await killedHolder(path);
        const kill = spyOn(process, 'kill').mockImplementation(() => {
            throw Object.assign(new Error('not permitted'), { code: 'EPERM' });
        });
        try {
            expect(await rejectionOf(acquireLock(path, options({ timeout: 100 })))).toContain(
                'Timed out',
            );
        } finally {
            kill.mockRestore();
        }
    });
});

describe('waiting for a lock', () => {
    test('says once what it waits for and how to clear it', async () => {
        const path = lockPath();
        const release = await acquireLock(path, options());
        WARNINGS.length = 0;
        const message = await rejectionOf(
            acquireLock(path, options({ warnAfter: 30, timeout: 250 })),
        );
        expect(WARNINGS).toHaveLength(1);
        for (const text of [WARNINGS[0], message]) {
            expect(text).toContain('thing lock');
            expect(text).toContain(path);
            expect(text).toContain(String(process.pid));
            expect(text).toContain('delete that file');
        }
        await release();
    });

    test('a short wait is silent', async () => {
        const path = lockPath();
        const release = await acquireLock(path, options());
        WARNINGS.length = 0;
        setTimeout(() => void release(), 30);
        const next = await acquireLock(path, options());
        expect(WARNINGS).toEqual([]);
        await next();
    });
});

describe('a process killed while creating a lock', () => {
    /** Runs a child that is killed during the write, in a folder of its own. */
    async function killedWriting(part: number): Promise<string> {
        const folder = await mkdtemp(join(root, 'writer-'));
        const path = join(folder, 'x.lock');
        const child = Bun.spawn([process.execPath, writer, path, String(part)], {
            stdout: 'pipe',
        });
        // It got as far as the kill and did not end by itself. Windows does not report the signal.
        expect(await child.stdout.text()).toBe('written');
        expect(await child.exited).not.toBe(0);
        return path;
    }

    test.each([
        ['nothing', 0],
        ['half of the marker', 0.5],
        ['the whole marker', 1],
    ])('never blocks others, having written %s', async (_name, part) => {
        const path = await killedWriting(part);
        const release = await acquireLock(path, options({ timeout: 1000 }));
        await release();
    });

    test('its temporary file is removed at once when the marker names it', async () => {
        const path = await killedWriting(1);
        const release = await acquireLock(path, options());
        await release();
        expect(await readdir(dirname(path))).toEqual([]);
    });

    test('its unreadable temporary file is removed after the time limit', async () => {
        const path = await killedWriting(0.5);
        const [left = ''] = await readdir(dirname(path));
        await (
            await acquireLock(path, options())
        )();
        expect(await readdir(dirname(path))).toEqual([left]);
        const old = new Date(Date.now() - 120_000);
        await utimes(join(dirname(path), left), old, old);
        await (
            await acquireLock(path, options())
        )();
        expect(await readdir(dirname(path))).toEqual([]);
    });
});

describe('a file system without hard links', () => {
    test.each(['ENOTSUP', 'EPERM', 'ENOSYS'])(
        'still locks when link fails with %s',
        async (code) => {
            const link = spyOn(fs, 'link').mockImplementation(async () =>
                Promise.reject(Object.assign(new Error('no links'), { code })),
            );
            try {
                const folder = await mkdtemp(join(root, 'nolink-'));
                const path = join(folder, 'x.lock');
                const release = await acquireLock(path, options());
                expect(link).toHaveBeenCalled();
                expect((await stat(path)).mode % 0o1000).toBe(expectedMode(0o600));
                expect(await readdir(folder)).toEqual(['x.lock']);
                expect(await rejectionOf(acquireLock(path, options({ timeout: 80 })))).toContain(
                    'Timed out',
                );
                await release();
                expect(await readdir(folder)).toEqual([]);
            } finally {
                link.mockRestore();
            }
        },
    );
});

describe('a new lock', () => {
    test('is private, has one name and keeps its time', async () => {
        const folder = await mkdtemp(join(root, 'new-'));
        const path = join(folder, 'x.lock');
        const release = await acquireLock(path, options());
        const first = await stat(path);
        expect(first.mode % 0o1000).toBe(expectedMode(0o600));
        expect(first.nlink).toBe(1);
        await new Promise((done) => {
            setTimeout(done, 20);
        });
        expect((await stat(path)).mtimeMs).toBe(first.mtimeMs);
        expect(await readdir(folder)).toEqual(['x.lock']);
        await release();
    });
});
