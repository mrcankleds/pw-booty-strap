import { expect, test } from 'bun:test';
import manifest from '../../../package.json' with { type: 'json' };
import { ownPlaywrightVersion } from './run-playwright.ts';

test('finds the version of the Playwright beside this package', () => {
    expect(ownPlaywrightVersion()).toBe(manifest.devDependencies['@playwright/test']);
});
