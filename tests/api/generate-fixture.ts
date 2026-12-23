// Generates the users, team and library APIs into the git-ignored `tests/api/.generated/` folder, for the API specs.
// Run it with `node tests/api/generate-fixture.ts`.
//
// Several scripts run this first, so it does nothing when neither its inputs nor its output have
// changed since the last run. Delete the output folder to force a run.

import { createHash } from 'node:crypto';
import { mkdir, readdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { isMissingPathError } from '../../src/lib/missing-path.ts';
import { removeFolder } from '../../src/lib/testing/remove-folder.ts';

const ROOT = fileURLToPath(new URL('../..', import.meta.url));
const OUTPUT = 'tests/api/.generated';
const SCHEMAS = {
    users: 'tests/api/fixtures/users-spec.yaml',
    team: 'tests/api/fixtures/team-spec.yaml',
};
/** The API whose generated tests `generated-tests.spec.ts` runs. */
const LIBRARY = 'tests/api/fixtures/library-spec.yaml';
/** What a user of that API would write, and where they would keep it. */
const OWN_FILES = {
    'tests/api/fixtures/library-test-data.ts': 'api/library/test-data.ts',
    'tests/api/fixtures/library-auth.ts': 'api/library/auth.ts',
    'tests/api/fixtures/library-identities.ts': 'identities.ts',
};
/** Holds the hash of the inputs and output of the last complete run. */
const STAMP = path.join(ROOT, OUTPUT, '.stamp');

/** Lists the files below a folder, relative to the root; empty when the folder does not exist. */
async function filesIn(folder: string): Promise<string[]> {
    try {
        const entries = await readdir(path.join(ROOT, folder), {
            recursive: true,
            withFileTypes: true,
        });
        return entries
            .filter((entry) => entry.isFile())
            .map((entry) => path.relative(ROOT, path.join(entry.parentPath, entry.name)));
    } catch (error: unknown) {
        if (isMissingPathError(error)) {
            return [];
        }
        throw error;
    }
}

/**
 * Hashes everything that decides the output, and the output itself. All of `src/` counts, rather
 * than a list of the generator's modules that could fall out of date.
 */
async function currentStamp(): Promise<string> {
    const sources = (await filesIn('src')).filter((file) => !file.endsWith('.test.ts'));
    const output = (await filesIn(OUTPUT)).filter((file) => path.join(ROOT, file) !== STAMP);
    const files = [
        ...sources,
        ...output,
        ...Object.values(SCHEMAS),
        LIBRARY,
        ...Object.keys(OWN_FILES),
        'bun.lock',
        'package.json',
        path.relative(ROOT, fileURLToPath(import.meta.url)),
    ].sort();
    const contents = await Promise.all(files.map(async (file) => readFile(path.join(ROOT, file))));
    const hash = createHash('sha256').update(process.version);
    files.forEach((file, index) => {
        const content = contents[index] ?? '';
        hash.update(`\0${file}\0${String(content.length)}\0`).update(content);
    });
    return hash.digest('hex');
}

const LAST = await readFile(STAMP, 'utf8').catch(() => undefined);
if (LAST === (await currentStamp())) {
    process.stdout.write('API fixture is up to date\n');
    process.exit(0);
}

const { generateApis } = await import('../../src/api/generate/generate.ts');

const RESULT = await generateApis(
    {
        apiOptions: { output: OUTPUT },
        api: Object.fromEntries(
            Object.entries(SCHEMAS).map(([slug, schema]) => [
                slug,
                { schema, baseUrl: 'http://127.0.0.1:3000' },
            ]),
        ),
    },
    { cwd: ROOT, offline: true },
);
const CRUD = `${OUTPUT}/crud`;
await removeFolder(path.join(ROOT, CRUD));
await mkdir(path.join(ROOT, CRUD, 'api/library'), { recursive: true });
for (const [from, to] of Object.entries(OWN_FILES)) {
    const content = await readFile(path.join(ROOT, from), 'utf8');
    // The path of the generated `test`, seen from where the copy is.
    const copy = content.replace('../.generated/crud/api/index.ts', '../index.ts');
    await writeFile(path.join(ROOT, CRUD, to), copy);
}
await generateApis(
    {
        apiOptions: {
            output: `${CRUD}/api`,
            identities: `${CRUD}/identities.ts`,
            cleanUp: true,
            generateTests: true,
        },
        api: { library: { schema: LIBRARY, baseUrl: 'http://127.0.0.1:3000' } },
    },
    { cwd: ROOT, offline: true, testDir: CRUD },
);
process.stdout.write(`generated ${String(RESULT.written.length)} entries\n`);
for (const warning of RESULT.warnings) {
    process.stderr.write(`warning: ${warning}\n`);
}
await writeFile(STAMP, await currentStamp());
