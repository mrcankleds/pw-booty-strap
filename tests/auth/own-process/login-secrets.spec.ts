import { mkdtemp, readdir, readFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join, relative } from 'node:path';
import { inflateRawSync } from 'node:zlib';
import { expect, test } from '@playwright/test';
import { stopRecording } from '../../../src/auth/runtime/stop-recording.ts';
import { keepsPasskeys } from '../../../src/auth/runtime/passkeys.ts';
import { runCases } from './run-cases.ts';
import { removeFolder } from '../../../src/lib/testing/remove-folder.ts';

const PASSWORD = 'typed-7f3a9c';
const SESSION = 'session-51be0d';

/** Before 1.65, Playwright copies a whole saved login, cookies too, into each trace. */
const KEPT_OUT = keepsPasskeys() ? [SESSION] : [];

/** Signatures of the ZIP format: an entry of the directory at the end of a file. */
const DIRECTORY_ENTRY = Buffer.from('504b0102', 'hex');

/** Reads every file in a ZIP archive, and in the archives inside it. */
function unzip(archive: Buffer): Map<string, Buffer> {
    const files = new Map<string, Buffer>();
    let at = archive.indexOf(DIRECTORY_ENTRY);
    while (at !== -1 && archive.subarray(at, at + 4).equals(DIRECTORY_ENTRY)) {
        const size = archive.readUInt32LE(at + 20);
        const [name, extra, comment] = [28, 30, 32].map((field) =>
            archive.readUInt16LE(at + field),
        );
        const start = archive.readUInt32LE(at + 42);
        const title = archive.toString('utf8', at + 46, at + 46 + (name ?? 0));
        const data =
            start + 30 + archive.readUInt16LE(start + 26) + archive.readUInt16LE(start + 28);
        const packed = archive.subarray(data, data + size);
        const content = archive.readUInt16LE(at + 10) === 0 ? packed : inflateRawSync(packed);
        files.set(title, content);
        if (title.endsWith('.zip')) {
            for (const [inner, bytes] of unzip(content)) {
                files.set(`${title}/${inner}`, bytes);
            }
        }
        at += 46 + (name ?? 0) + (extra ?? 0) + (comment ?? 0);
    }
    return files;
}

/** Reads every file in a folder, and in the archives there. */
async function filesIn(directory: string): Promise<Map<string, Buffer>> {
    const files = new Map<string, Buffer>();
    for (const entry of await readdir(directory, { recursive: true, withFileTypes: true })) {
        const path = join(entry.parentPath, entry.name);
        if (entry.isFile()) {
            const content = await readFile(path);
            const name = relative(directory, path);
            files.set(name, content);
            for (const [inner, bytes] of name.endsWith('.zip') ? unzip(content) : []) {
                files.set(`${name}/${inner}`, bytes);
            }
        }
    }
    return files;
}

test('a password that a login types is in no report, trace or output', async ({ browserName }) => {
    test.setTimeout(90_000);
    const directory = await mkdtemp(join(tmpdir(), 'pb-login-secrets-'));
    try {
        const output = await runCases('login-secrets', browserName, {
            LOGIN_SECRETS_OUTPUT: directory,
            LOGIN_SECRETS_PASSWORD: PASSWORD,
            LOGIN_SECRETS_SESSION: SESSION,
        });
        // Every route did sign in.
        expect(output).toContain('4 passed');
        for (const user of ['api', 'other', 'cleaner']) {
            expect(output).toContain(`as user=${user}`);
        }

        const found = await filesIn(directory);
        found.set('output', Buffer.from(output));
        const names = [...found.keys()];
        expect(names.filter((name) => name.endsWith('trace.zip')).length).toBeGreaterThan(3);
        expect(names.filter((name) => name.endsWith('.network')).length).toBeGreaterThan(3);
        expect(names.filter((name) => found.get(name)?.includes(PASSWORD) === true)).toEqual([]);
        // The saved logins have to hold the session and the passkey, and nothing else may.
        const states = names.filter((name) => dirname(name) === join('auth', 'state'));
        const keys = states.flatMap(
            (name) => /"privateKey":"([^"]+)"/u.exec(String(found.get(name)))?.[1] ?? [],
        );
        expect(keys).toHaveLength(keepsPasskeys() ? 4 : 0);
        for (const secret of [...KEPT_OUT, ...keys]) {
            const holders = names.filter((name) => found.get(name)?.includes(secret) === true);
            expect(holders.length).toBeGreaterThan(0);
            expect(holders.filter((name) => !states.includes(name))).toEqual([]);
        }
    } finally {
        await removeFolder(directory);
    }
});

test('refuses to log in when Playwright records in a way that is not known', async ({
    context,
}) => {
    const connection: unknown = Reflect.get(context, '_connection');
    // An object without the listener, as another version of Playwright might have.
    Reflect.set(context, '_connection', {});
    try {
        await expect(stopRecording(context)).rejects.toThrow(
            /cannot keep the password of a UI login out of its reports, so nobody was signed in/u,
        );
    } finally {
        Reflect.set(context, '_connection', connection);
    }
});
