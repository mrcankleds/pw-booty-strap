// Keeps the skill for AI assistants honest: whatever it names has to exist. An assistant believes it.

import { describe, expect, test } from 'bun:test';
import { existsSync, globSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { renderSkills } from '../scaffold/templates.ts';
import { resolveOptions } from '../scaffold/options.ts';

const ROOT = path.resolve(import.meta.dir, '../..');

/** The skill, as a new project gets it. */
const render = async (isLearning: boolean): Promise<string> => {
    const ai = { assistants: ['claude'], isLearning } as const;
    const options = resolveOptions({ targetDir: 'demo', packageManager: 'npm', ai });
    return (await renderSkills(options))[0]?.content ?? '';
};
const SKILL = await render(false);

/**
 * Reads source files as text. Importing the page objects would count them in the coverage of the unit
 * tests, and other tests cover them.
 */
const source = (pattern: string): string =>
    globSync(pattern, { cwd: ROOT })
        .map((file) => readFileSync(path.join(ROOT, file), 'utf8'))
        .join('\n');

/** The code spans that match a pattern. */
const spans = (pattern: RegExp): readonly string[] =>
    [...SKILL.matchAll(/`([^`\n]+)`/gu)]
        .map((match) => match[1] ?? '')
        .filter((span) => pattern.test(span));

describe('the skill for AI assistants', () => {
    test('has the two fields of the Agent Skills format, within their limits', () => {
        const [, name, description = ''] =
            /^---\nname: (.+)\ndescription: (.+)\n---\n/u.exec(SKILL) ?? [];
        // It has to be the name of the folder.
        expect(name).toBe('pw-booty-strap');
        expect(description.length).toBeGreaterThan(0);
        expect(description.length).toBeLessThanOrEqual(1024);
        // YAML would read ": " as the start of a value.
        expect(description).not.toContain(': ');
    });

    test('stays short, because an assistant reads it for every task', async () => {
        expect((await render(true)).split('\n').length).toBeLessThan(140);
    });

    test('leaves no placeholder open', async () => {
        expect(await render(true)).not.toContain('{{');
    });

    test('only names guides that the package has', () => {
        const guides = spans(/\.md$/u);
        expect(guides.length).toBeGreaterThan(5);
        expect(guides.filter((file) => !existsSync(path.join(ROOT, 'docs', file)))).toEqual([]);
    });

    test('only names commands that exist', () => {
        const cli = readFileSync(path.join(ROOT, 'src/cli.ts'), 'utf8');
        const commands = /COMMANDS = \[([^\]]+)\]/u.exec(cli)?.[1] ?? '';
        const named = [...SKILL.matchAll(/npx pw-booty-strap ([\w-]+)/gu)].map((match) => match[1]);
        expect(named).toContain('draft');
        expect(named.filter((name) => !commands.includes(`'${String(name)}'`))).toEqual([]);
    });

    test('lists every ready-made component, and only those', () => {
        const text = source('src/pom/{molecules,organisms}/*/*.ts');
        const components = [...text.matchAll(/^export class (\w+)/gmu)].map(
            (match) => match[1] ?? '',
        );
        expect(components.length).toBeGreaterThan(20);
        expect([...spans(/^[A-Z][A-Za-z]+$/u)].sort()).toEqual(components.sort());
    });

    test('only names functions and assertions that exist', () => {
        const element = source('src/pom/BaseLocator.ts');
        const assertions = spans(/^expect[A-Z]\w+$/u);
        expect(assertions).toContain('expectVisible');
        expect(assertions.filter((name) => !element.includes(`async ${name}(`))).toEqual([]);
        expect(spans(/^env\('/u)).toHaveLength(1);
        expect(source('src/auth/index.ts')).toMatch(/\benv\b/u);
    });
});
