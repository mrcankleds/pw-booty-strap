import { afterEach, beforeEach, expect, test } from 'bun:test';
import { existsSync } from 'node:fs';
import { mkdtemp, readFile, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { removeFolder } from '../../../lib/testing/remove-folder.ts';
import { findSite, withSiteConfig } from './site.ts';

const SITE = 'http://localhost:3000';

let folder = '';
beforeEach(async () => {
    folder = await mkdtemp(join(tmpdir(), 'pw-site-'));
});
afterEach(async () => {
    await removeFolder(folder);
});

test('uses the config of the project, unless the user says where the site is', async () => {
    await writeFile(join(folder, 'playwright.config.ts'), '');

    expect(findSite({}, ['/login'], folder)).toBeUndefined();
    expect(findSite({ 'base-url': SITE }, ['/login'], folder)).toEqual({
        baseURL: SITE,
        browser: 'chromium',
        storageState: undefined,
    });
    expect(findSite({ browser: 'chrome' }, ['/login'], folder)).toContain(
        '--browser is for opening pages without your Playwright config.',
    );
});

test('needs no base URL for whole addresses, and finds the saved login', async () => {
    await writeFile(join(folder, 'state.json'), '{}');
    const flags = { browser: 'msedge', 'storage-state': 'state.json' };

    expect(findSite(flags, [`${SITE}/login`], folder)).toEqual({
        baseURL: undefined,
        browser: 'msedge',
        storageState: join(folder, 'state.json'),
    });
});

test.each([
    [{}, 'There is no Playwright config here, so say where your site is'],
    [{ 'base-url': 'localhost:3000' }, '--base-url is the whole address of your site'],
    [{ 'base-url': SITE, identity: 'admin' }, '--identity needs a Playwright config'],
    [{ 'base-url': SITE, 'storage-state': 'no.json' }, 'no.json, which --storage-state names'],
    [{ 'base-url': SITE, browser: 'chrom' }, 'Unknown browser "chrom" in --browser'],
])('explains what is wrong with %j', (flags, message) => {
    expect(findSite(flags, ['/login'], folder)).toContain(message);
});

test('does not repeat a password in an address', () => {
    const problem = findSite({ 'base-url': 'http://sam:hunter2@localhost' }, ['/'], folder);

    expect(problem).toContain('without a user name or password');
    expect(problem).not.toContain('hunter2');
});

test('makes a config that is gone afterwards, also when the work fails', async () => {
    let place = '';
    const work = withSiteConfig(
        { baseURL: "http://localhost/it's", browser: 'chrome', storageState: undefined },
        async (created, configFile) => {
            place = created;
            const config = await readFile(join(created, configFile), 'utf8');
            expect(config).toContain(
                `"browsers":["chrome"],"use":{"baseURL":"http://localhost/it's"}`,
            );
            throw new Error('stopped');
        },
    );

    expect(await work.catch(String)).toBe('Error: stopped');
    expect(existsSync(place)).toBe(false);
});
