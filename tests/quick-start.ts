/**
 * Follows the "Quick Start" section of the README word for word, as a newcomer would, and then writes
 * the first page object of the guide by hand, so that neither can drift apart from the package. Only the
 * address of the site is replaced, by that of a small local one.
 * Used by `consumer-import.ts`, which supplies a registry that serves the packed package.
 */
import { access, mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { attempt, run, shellCommand, type TEnvironment } from './smoke.ts';

/** The address that the README asks its reader to replace. */
const PLACEHOLDER = 'https://your-site.example';

/** The page that the README drafts. It is complete enough to pass every generated test. */
const LOGIN = `<!doctype html>
<html lang="en">
    <head>
        <meta charset="utf-8" />
        <meta name="viewport" content="width=device-width, initial-scale=1" />
        <meta name="description" content="Sign in to the shop to see your orders." />
        <link rel="icon" href="data:," />
        <title>Sign in</title>
    </head>
    <body>
        <main>
            <h1>Sign in</h1>
            <form>
                <p><label>Email <input type="email" autocomplete="username" /></label></p>
                <p>
                    <label>Password <input type="password" autocomplete="current-password" /></label>
                </p>
                <button>Sign in</button>
            </form>
        </main>
    </body>
</html>`;

/** The shell commands of the section, one string for each block. */
function quickStartOf(readme: string): readonly [string, string, string] {
    const section = readme.split('\n## Quick Start\n')[1]?.split('\n## ')[0] ?? '';
    const blocks = [...section.matchAll(/^```sh\n([\s\S]*?)\n```$/gmu)].map(
        ([, commands = '']) => commands,
    );
    const [first, draft, generate] = blocks;
    if (
        first === undefined ||
        draft === undefined ||
        generate === undefined ||
        blocks.length > 3 ||
        !draft.split(/\s+/u).some((word) => word === PLACEHOLDER)
    ) {
        throw new Error(
            `The README's quick start has changed (${String(blocks.length)} blocks of commands). Change this script to match.`,
        );
    }
    return [first, draft, generate];
}

/** The files of the guide's first page object: the page and its test, by path. */
function firstPageOf(guide: string): readonly (readonly [file: string, code: string])[] {
    const section = guide.split('\n## Your First Page\n')[1]?.split('\n## ')[0] ?? '';
    const files = [...section.matchAll(/^```ts\n\/\/ (\S+)\n([\s\S]*?)^```$/gmu)].map(
        ([, file = '', code = '']) => [file, code] as const,
    );
    const names = files.map(([file]) => file).join(', ');
    if (names !== 'tests/pages/login.page.ts, tests/login.spec.ts') {
        throw new Error(
            `The first page of the page object guide has changed (${names}). Change this script to match.`,
        );
    }
    return files;
}

/** Starts a site with a sign-in page, and nothing else. */
function startSite(): { address: string; stop: () => Promise<void> } {
    const server = Bun.serve({
        port: 0,
        hostname: '127.0.0.1',
        fetch: ({ url }) =>
            new URL(url).pathname === '/login'
                ? new Response(LOGIN, { headers: { 'content-type': 'text/html' } })
                : new Response('Not found', { status: 404 }),
    });
    return {
        address: `http://127.0.0.1:${String(server.port)}`,
        stop: async () => server.stop(true),
    };
}

/**
 * Runs the commands of the README's quick start in a new folder, then puts the guide's first page in
 * place of the drafted one. That one is a constant, so its generated tests run for both forms.
 * @param folder - Where to create the projects. It must not exist.
 * @param env - The environment of the commands, with the registry to use.
 * @param readme - The text of the README.
 * @param guide - The text of the page object guide.
 */
export async function followQuickStart(
    folder: string,
    env: TEnvironment,
    readme: string,
    guide: string,
): Promise<void> {
    const [first, draft, generate] = quickStartOf(readme);
    const firstPage = firstPageOf(guide);
    // npx asks before it installs a package that is new to it. Without a user agent of its own, it
    // would pass on that of the package manager that started this script.
    const user = { ...env, npm_config_yes: 'true', npm_config_user_agent: '' };

    const example = path.join(folder, 'example');
    await mkdir(example, { recursive: true });
    await run({ cwd: example, env: user }, ...shellCommand(first));

    const own = path.join(folder, 'own site');
    await mkdir(own);
    const site = startSite();
    try {
        const { code, text } = await attempt(
            { cwd: own, env: user },
            ...shellCommand(draft.replace(PLACEHOLDER, site.address)),
        );
        process.stdout.write(`${text}\n`);
        if (code !== 0) {
            throw new Error(`Drafting a page as in the README failed with exit code ${code}.`);
        }
        const project = path.join(own, 'my-tests');
        await run({ cwd: project, env: user }, ...shellCommand(generate));
        await access(path.join(project, 'tests', 'generated', 'ui', 'LoginPage.spec.ts'));
        await run({ cwd: project, env: user }, 'npm', 'run', 'typecheck');

        for (const [file, source] of firstPage) {
            await writeFile(path.join(project, file), source);
        }
        await run({ cwd: project, env: user }, ...shellCommand(generate));
        await run({ cwd: project, env: user }, 'npm', 'run', 'typecheck');
    } finally {
        await site.stop();
    }
}
