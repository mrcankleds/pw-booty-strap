// Checks what the compiler says about a mistake in a call, and where. The type tests in
// `tests/api/types.check.ts` prove that such calls are errors, but not that the text helps.

import { afterAll, expect, test } from 'bun:test';
import { mkdtemp } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { removeFolder } from '../../../lib/testing/remove-folder.ts';

const ROOT = path.resolve(import.meta.dir, '../../../..');
const HEADER = `import type { TApiFixture } from 'pw-booty-strap/api';
import type { USERS_API } from 'users-wrapper';
declare const APIS: TApiFixture<{ readonly users: typeof USERS_API }>;
const USERS = APIS.users.endpoint('/users');
`;
const FOLDER = await mkdtemp(path.join(tmpdir(), 'endpoint-errors-'));

afterAll(async () => {
    await removeFolder(FOLDER);
});

/** Each mistake, the code that the error must start at, and what the error must say. */
const MISTAKES = [
    ["USERS.get({ query: { srt: 'name' } });", 'srt', "Did you mean to write 'sort'?"],
    ["USERS.get.withResponse({ query: { srt: 'a' } });", 'srt', "Did you mean to write 'sort'?"],
    ['USERS.get.raw({ anonymus: true });', 'anonymus', "Did you mean to write 'anonymous'?"],
    ["USERS.patch(1, { nme: 'Ada' });", 'nme', "'nme' does not exist in type 'TNewUser'"],
    [
        "APIS.users.endpoint('/users/{id}').get('1');",
        "'1'",
        "'string' is not assignable to parameter of type 'number'",
    ],
    ["APIS.users.endpoint('/user');", "'/user'", `type '"/users" | "/users/{id}"'`],
] as const;

/** Compiles some code against the types of this package, and returns the compiler's output. */
async function compile(code: string): Promise<string> {
    const config = {
        extends: path.join(ROOT, 'tsconfig.json'),
        compilerOptions: {
            typeRoots: [path.join(ROOT, 'node_modules/@types')],
            paths: {
                'pw-booty-strap/api': [path.join(ROOT, 'src/api/index.ts')],
                'users-wrapper': [path.join(ROOT, 'tests/api/fixtures/users-wrapper.ts')],
            },
        },
        include: [],
        files: ['calls.ts'],
    };
    await Bun.write(path.join(FOLDER, 'package.json'), '{"type":"module"}');
    await Bun.write(path.join(FOLDER, 'tsconfig.json'), JSON.stringify(config));
    await Bun.write(path.join(FOLDER, 'calls.ts'), code);
    const compiler = path.join(ROOT, 'node_modules/typescript/bin/tsc');
    const run = Bun.spawn([process.execPath, compiler, '-p', FOLDER, '--pretty', 'false'], {
        cwd: FOLDER,
        stdout: 'pipe',
    });
    // Windows cannot delete the folder while the compiler still runs in it.
    const [output] = await Promise.all([new Response(run.stdout).text(), run.exited]);
    return output;
}

test('the compiler reports a mistake where it is, and says what is wrong', async () => {
    const lines = MISTAKES.map(([code]) => code);
    const output = await compile(`${HEADER}${lines.join('\n')}\n`);
    const firstLine = HEADER.split('\n').length;
    const errors = output.split(/^(?=.*calls\.ts\(\d)/mu).filter((error) => error !== '');
    expect(errors).toHaveLength(MISTAKES.length);
    for (const [index, [code, at, text]] of MISTAKES.entries()) {
        const position = `calls.ts(${String(firstLine + index)},${String(code.lastIndexOf(at) + 1)})`;
        expect(errors[index]).toContain(position);
        expect(errors[index]).toContain(text);
    }
}, 30_000);
