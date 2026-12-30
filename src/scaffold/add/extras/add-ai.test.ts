import { describe, expect, setDefaultTimeout, test } from 'bun:test';
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { EXISTING, useExistingProject } from '../../../lib/testing/existing-project.ts';

// Each test starts a process, which takes longer than the default limit on a slow machine.
setDefaultTimeout(30_000);

const PROJECT = useExistingProject();
const { run, snapshot } = PROJECT;
const CLAUDE_SKILL = path.join('.claude', 'skills', 'pw-booty-strap', 'SKILL.md');
const SHARED_SKILL = path.join('.agents', 'skills', 'pw-booty-strap', 'SKILL.md');

describe('add ai', () => {
    test('writes the same skill for each assistant, and changes nothing else', async () => {
        const { stdout, code } = await run('add', 'ai', '--ai', 'claude,codex,cursor', '-p', 'npm');
        expect(code).toBe(0);
        const { [CLAUDE_SKILL]: claude = '', [SHARED_SKILL]: shared, ...others } = await snapshot();
        expect(others).toEqual({ ...EXISTING });
        expect(claude).toStartWith('---\nname: pw-booty-strap\n');
        expect(claude).toContain('`npx pw-booty-strap draft /login`');
        expect(claude).not.toMatch(/\{\{|The User Is Learning/u);
        expect(shared).toBe(claude);
        expect(stdout).toContain('Added 2 files to');
        expect(stdout).toContain('Start your AI assistant again');
        expect(stdout).not.toMatch(/stays? as|playwright install|\.gitignore/u);
        // The skill is about this package, so the project needs it.
        expect(stdout).toContain('devDependencies.pw-booty-strap=');
    });

    test('leaves the instructions of the project alone, and prints a line for them', async () => {
        const instructions = 'Use tabs.\n';
        await writeFile(path.join(PROJECT.dir, 'AGENTS.md'), instructions);
        const { stdout } = await run('add', '--ai', 'codex');
        expect(stdout).toContain('Your AGENTS.md stays as it is.');
        expect(stdout).toContain('  For Playwright tests, use the pw-booty-strap skill.');
        expect((await snapshot())['AGENTS.md']).toBe(instructions);
    });

    test('goes with layers and --learning, in the folder of the tests', async () => {
        await writeFile(
            path.join(PROJECT.dir, 'playwright.config.js'),
            "module.exports = { testDir: './e2e' };\n",
        );
        const { code } = await run('add', 'pom', '--ai', 'copilot', '--learning');
        expect(code).toBe(0);
        const files = await snapshot();
        expect(Object.keys(files)).toContain(path.join('e2e', 'pages', 'index.ts'));
        expect(files[SHARED_SKILL]).toContain('`e2e/pages`');
        expect(files[SHARED_SKILL]).toContain('## The User Is Learning');
    });

    test('never replaces a skill, and writes nothing beside one', async () => {
        await mkdir(path.dirname(path.join(PROJECT.dir, SHARED_SKILL)), { recursive: true });
        await writeFile(path.join(PROJECT.dir, SHARED_SKILL), 'mine');
        const { stderr, code } = await run('add', '--ai', 'claude,codex');
        expect(code).toBe(2);
        expect(stderr).toContain('.agents/skills/pw-booty-strap/SKILL.md');
        const files = await snapshot();
        expect(files[SHARED_SKILL]).toBe('mine');
        expect(files[CLAUDE_SKILL]).toBeUndefined();
    });

    test('says what to type in CI, where nobody can answer', async () => {
        const { stderr, code } = await run('add', 'ai');
        expect(code).toBe(2);
        expect(stderr).toContain('Name your assistants, as in --ai claude,codex.');
        expect(await snapshot()).toEqual({ ...EXISTING });
    });
});
