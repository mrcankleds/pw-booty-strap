import { mkdtemp } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, test } from '@playwright/test';
import { runCases } from './run-cases.ts';
import { removeFolder } from '../../../src/lib/testing/remove-folder.ts';

/** What the failing run printed, as Playwright's JSON report. */
let report = '';

/** The errors of one failing test, as the user reads them. */
function errorsOf(title: string): string {
    const errors: string[] = [];
    JSON.parse(report, (_key, value: unknown) => {
        if (typeof value === 'object' && value !== null && 'title' in value && 'tests' in value) {
            if (value.title === title) {
                errors.push(JSON.stringify(value.tests));
            }
        }
        return value;
    });
    return errors.join('\n');
}

test.beforeAll(async ({ browserName }) => {
    test.setTimeout(90_000);
    const directory = await mkdtemp(join(tmpdir(), 'pb-login-errors-'));
    report = await runCases('login-errors', browserName, {
        LOGIN_ERRORS_DIRECTORY: join(directory, 'auth'),
        LOGIN_ERRORS_OUTPUT: join(directory, 'results'),
    });
    await removeFolder(directory);
});

for (const [identity, step] of [
    ['wrongLocator', 'Missing button'],
    ['lateLocator', 'Late button'],
] as const) {
    test(`a wrong locator reaches the user: ${identity}`, () => {
        const errors = errorsOf(identity);
        expect(errors).toContain(`identity \\"${identity}\\"`);
        expect(errors).toContain('locator.click: Timeout');
        expect(errors).toContain(step);
        // The report points at the line of the login, not at the package.
        expect(errors).toContain('login-errors.cases.ts');
        expect(errors).not.toContain('Test timeout');
        expect(errors).not.toContain('has been closed');
    });
}

test('typed values are never shown', () => {
    const errors = errorsOf('lockedField');
    expect(errors).toContain('locator.fill: Timeout');
    expect(errors).toContain("getByLabel('Locked')");
    // The report quotes the source line, so only the messages themselves are checked.
    expect(errors).not.toMatch(/fill\(\\+"TYPED-SECRET/u);
});

test('a login that never ends fails before the test does', () => {
    const errors = errorsOf('endless');
    expect(errors).toContain('identity \\"endless\\"');
    expect(errors).toContain('did not finish within');
    expect(errors).not.toContain('Test timeout');
});
