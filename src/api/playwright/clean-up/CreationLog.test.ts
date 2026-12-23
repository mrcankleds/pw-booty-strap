import { afterEach, beforeEach, expect, test } from 'bun:test';
import { appendFile, mkdtemp, readdir, readFile, utimes, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { CreationLog } from './CreationLog.ts';
import { removeCreations } from './CreationTracker.ts';
import { removeFolder } from '../../../lib/testing/remove-folder.ts';

const USER = { api: 'shop', baseUrl: 'https://x.test', endpoint: '/users', identity: 'admin' };
/** A marker of a process that cannot exist here any more, and one from another machine. */
const ENDED = 2 ** 30;

let root = '';
let directory = '';
beforeEach(async () => {
    root = await mkdtemp(join(tmpdir(), 'pb-creation-log-'));
    directory = join(root, '.clean-up');
});
afterEach(async () => {
    await removeFolder(root);
});

/** The path of the only log file. */
async function onlyFile(): Promise<string> {
    const [name = '', ...others] = await readdir(join(directory, 'records'));
    expect(others).toEqual([]);
    return join(directory, 'records', name);
}

/** Makes the log look as if another process, or another machine, had written it. */
async function pretend(change: object): Promise<string> {
    const path = await onlyFile();
    const [owner = '', ...lines] = (await readFile(path, 'utf8')).split('\n');
    const marker: unknown = JSON.parse(owner);
    await writeFile(path, [JSON.stringify(Object.assign({}, marker, change)), ...lines].join('\n'));
    return path;
}

test('writes nothing until something is created, and leaves nothing when all is gone', async () => {
    const log = await CreationLog.create(directory);
    expect(await readdir(join(directory, 'records'))).toEqual([]);
    expect(await readFile(join(directory, '.gitignore'), 'utf8')).toBe('*\n');

    const first = log.add(USER);
    const second = log.add(USER, { id: '2' });
    log.identify(first, { id: '1' });
    expect(log.open.map(({ identifiers }) => identifiers)).toEqual([{ id: '2' }, { id: '1' }]);

    log.close(second);
    expect(await onlyFile()).toContain('.jsonl');
    log.close(first);
    expect(await readdir(join(directory, 'records'))).toEqual([]);

    // The same log can be used again.
    log.add(USER);
    expect(await readFile(await onlyFile(), 'utf8')).toStartWith('{"pid":');
});

test('keeps what there is no time to delete for the next run', async () => {
    const log = await CreationLog.create(directory);
    log.add(USER, { id: '1' });
    const deleted: unknown[] = [];
    const remove = async (_creation: object, identifiers: object): Promise<undefined> => {
        deleted.push(identifiers);
        return Promise.resolve(undefined);
    };
    const left = await removeCreations(log, log.open, remove, Date.now() - 1);
    expect(left).toEqual(['shop /users (1) was not deleted: there was no time left.']);
    expect(deleted).toEqual([]);

    expect(await removeCreations(log, log.open, remove, Date.now() + 60_000)).toEqual([]);
    expect(deleted).toEqual([{ id: '1' }]);
    expect(log.open).toEqual([]);
});

test('gives back what an ended process left, but not what a running one uses', async () => {
    const log = await CreationLog.create(directory);
    log.add(USER, { id: '1' });
    log.close(log.add(USER, { id: '2' }));
    log.add(USER);
    expect(CreationLog.abandoned(directory)).toEqual([]);

    await pretend({ pid: ENDED });
    const [left, ...others] = CreationLog.abandoned(directory);
    expect(others).toEqual([]);
    expect(left?.open).toMatchObject([USER, { ...USER, identifiers: { id: '1' } }]);
    expect(left?.open[0]).not.toHaveProperty('identifiers');
});

test('waits a day before it takes over the file of another machine', async () => {
    (await CreationLog.create(directory)).add(USER, { id: '1' });
    const path = await pretend({ host: 'another-machine' });
    expect(CreationLog.abandoned(directory)).toEqual([]);

    const yesterday = new Date(Date.now() - 25 * 60 * 60 * 1000);
    await utimes(path, yesterday, yesterday);
    expect(CreationLog.abandoned(directory)).toHaveLength(1);
});

test('ignores a line that a killed process did not finish, and lines that are not its own', async () => {
    (await CreationLog.create(directory)).add(USER, { id: '1' });
    const path = await pretend({ pid: ENDED });
    await appendFile(path, '[]\n{"key":"x","closed":false}\n{"key":"y","api":"shop","baseU');

    expect(CreationLog.abandoned(directory)[0]?.open).toHaveLength(1);
});

test('refuses a folder that holds something else', async () => {
    await writeFile(join(root, 'notes.txt'), 'mine');
    expect(await CreationLog.create(root).catch(String)).toContain('was not created by');
    expect(await readdir(root)).toEqual(['notes.txt']);
});

test('has nothing to give back without a folder', () => {
    expect(CreationLog.abandoned(directory)).toEqual([]);
});
