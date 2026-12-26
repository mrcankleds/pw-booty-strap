import { afterEach, beforeEach, describe, expect, test } from 'bun:test';
import { mkdtemp, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';
import { removeFolder } from '../../lib/testing/remove-folder.ts';
import { readDebuggingPort } from './debugging-port.ts';

let folder = '';

/** Writes the file as Chromium does. */
async function notePort(content: string): Promise<void> {
    await writeFile(path.join(folder, 'DevToolsActivePort'), content);
}

describe('readDebuggingPort', () => {
    beforeEach(async () => {
        folder = await mkdtemp(path.join(tmpdir(), 'pb-port-'));
    });

    afterEach(async () => {
        await removeFolder(folder);
    });

    test('reads the port that the browser chose', async () => {
        await notePort('50123\n/devtools/browser/1');

        expect(await readDebuggingPort(folder)).toBe(50_123);
    });

    test('waits for a browser that notes its port late, and in parts', async () => {
        const port = readDebuggingPort(folder);
        await sleep(80);
        await notePort('');
        await sleep(80);
        await notePort('501');
        await sleep(80);
        await notePort('50123\n/devtools/browser/1');

        expect(await port).toBe(50_123);
    });

    test('says so when the browser never opens a port', async () => {
        await expect(readDebuggingPort(folder, 100)).rejects.toThrow(
            'Chromium, which did not open a port within 0.1 seconds',
        );
    });
});
