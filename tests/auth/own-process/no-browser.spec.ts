import { mkdir } from 'node:fs/promises';
import { join } from 'node:path';
import { expect, test } from '@playwright/test';
import { runCases } from './run-cases.ts';
import { temporaryFolder } from '../../../src/lib/testing/temporary-folder.ts';

test('API tests need no browser, also when an identity signs in through one', async ({
    browserName,
}) => {
    const directory = await temporaryFolder('pb-no-browser-');
    const browsers = join(directory, 'browsers');
    await mkdir(browsers);
    const output = await runCases('no-browser', browserName, {
        NO_BROWSER_DIRECTORY: join(directory, 'auth'),
        NO_BROWSER_OUTPUT: join(directory, 'results'),
        PLAYWRIGHT_BROWSERS_PATH: browsers,
    });
    // The second test proves that there really was no browser.
    expect(output).toContain("Executable doesn't exist");
    expect(output).toMatch(/1 failed[\s\S]*opens a page[\s\S]*1 passed/u);
});
