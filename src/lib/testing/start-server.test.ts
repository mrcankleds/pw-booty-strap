import { expect, test } from 'bun:test';
import { writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { rejectionOf } from './rejection-of.ts';
import { runExport } from './run-export.ts';
import { startServer } from './start-server.ts';
import { temporaryFolder } from './temporary-folder.ts';

test('answers on an address of its own', async () => {
    const [first, second] = await Promise.all(
        ['first', 'second'].map(async (name) =>
            startServer((request, response) => {
                response.end(`${name} ${String(request.url)}`);
            }),
        ),
    );
    expect(first?.origin).toMatch(/^http:\/\/127\.0\.0\.1:\d+$/u);
    expect(await (await fetch(`${String(first?.origin)}/a?b=1`)).text()).toBe('first /a?b=1');
    expect(await (await fetch(`${String(second?.origin)}/`)).text()).toBe('second /');
    await Promise.all([first?.close(), second?.close()]);
});

test('close drops a request that is never answered, and frees the address', async () => {
    const arrived = Promise.withResolvers<undefined>();
    const { origin, close } = await startServer(() => {
        arrived.resolve(undefined);
    });
    const unanswered = rejectionOf(fetch(origin));
    await arrived.promise;
    await close();
    expect(await unanswered).not.toBe('');
    expect(await rejectionOf(fetch(origin))).not.toBe('');
});

test('a server that is left open does not keep the process running', async () => {
    const helper = new URL('start-server.ts', import.meta.url).href;
    const file = pathToFileURL(join(await temporaryFolder('pb-server-'), 'open.mjs'));
    await writeFile(
        file,
        `import { startServer } from '${helper}';
export const open = async () => (await startServer(() => undefined)).origin;`,
    );
    const { code, stdout, stderr } = await runExport(file, 'open', []);
    expect({ code, stderr }).toEqual({ code: 0, stderr: '' });
    expect(stdout).toContain('http://127.0.0.1:');
}, 20_000);
