import { expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import {
    LINT_PACKAGES,
    LINT_TYPESCRIPT_RANGE,
    lintRuleLines,
    playwrightConfigLines,
    TYPESCRIPT_RANGE,
} from './lint-settings.ts';

const ROOT = path.resolve(import.meta.dir, '../../..');

/** Reads the versions that this repository is developed with. */
const versionsIn = (file: string): Readonly<Record<string, string>> => {
    const manifest = JSON.parse(readFileSync(path.join(ROOT, file), 'utf8')) as {
        readonly devDependencies: Readonly<Record<string, string>>;
    };
    return manifest.devDependencies;
};

/** The major version that a range starts with. */
const majorOf = (range: string | undefined): string | undefined =>
    /(\d+)\./u.exec(range ?? '')?.[1];

test('projects get the major versions that this repository checks itself with', () => {
    const own = versionsIn('tools/lint/package.json');
    for (const [name, range] of Object.entries(LINT_PACKAGES)) {
        expect([name, majorOf(range)]).toEqual([name, majorOf(own[name])]);
    }
    expect(LINT_TYPESCRIPT_RANGE).toBe(`^${String(own['typescript'])}`);
    expect(TYPESCRIPT_RANGE).toBe(`^${String(versionsIn('package.json')['typescript'])}`);
});

test('finds a missing await by type, or by name where there are no types', () => {
    const typed = lintRuleLines({ files: 'tests/**/*.ts', hasTypes: true }).join('\n');
    expect(typed).toContain('projectService: true');
    expect(typed).toContain('no-floating-promises');
    const untyped = lintRuleLines({ files: 'tests/**/*.js', hasTypes: false }).join('\n');
    expect(untyped).not.toContain('projectService');
    expect(untyped).toContain('includePageLocatorMethods: true');
});

test('takes the assertions of page objects for assertions', () => {
    const lines = playwrightConfigLines('tests/**', false).join('\n');
    const source = /assertFunctionPatterns: \['(.*)'\]/u.exec(lines)?.[1] ?? '';
    // The config is JavaScript, in which each backslash is written twice.
    const pattern = new RegExp(source.replaceAll('\\\\', '\\'), 'u');
    for (const name of ['expectVisible', 'login.form.expectVisible']) {
        expect(name).toMatch(pattern);
    }
    expect('unexpected').not.toMatch(pattern);
});

test.each([
    [false, "import playwright from 'eslint-plugin-playwright';"],
    [true, "const playwright = require('eslint-plugin-playwright');"],
])('writes lines for a config with require: %p', (isCommonJs, first) => {
    const lines = playwrightConfigLines('e2e/**', isCommonJs);
    expect(lines[0]?.trim()).toBe(first);
    expect(lines).toContain("    files: ['e2e/**'],");
});
