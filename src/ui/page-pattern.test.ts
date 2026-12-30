import { expect, test } from 'bun:test';
import { matchesPattern, parsePagePattern } from './page-pattern.ts';

test.each([
    ['tests/pages/*.page.ts', 'login.page.ts', 'login.ts'],
    ['tests/pages/**/*Page.tsx', 'LoginPage.tsx', 'LoginPage.ts'],
    ['*.cjs', 'login.cjs', 'login.js'],
    ['pages/page-*.ts', 'page-login.ts', 'login-page.ts'],
    ['pages/a*a.ts', 'aa.ts', 'a.ts'],
])('%s takes %s and not %s', (text, taken, left) => {
    const pattern = parsePagePattern(text);
    if (pattern === undefined) {
        throw new Error('This should be a pattern.');
    }
    expect(matchesPattern(pattern, taken)).toBe(true);
    expect(matchesPattern(pattern, left)).toBe(false);
});

test.each(['tests/*/a.ts', 'tests/**', '*/*.ts', '*.*.ts', 'a/{b,c}*.ts', 'a/*.json', '**.ts'])(
    '%s is not supported',
    (text) => {
        expect(parsePagePattern(text)).toBeUndefined();
    },
);
