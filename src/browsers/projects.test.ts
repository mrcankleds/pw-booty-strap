import { expect, test } from 'bun:test';
import { defineConfig } from '../define-config.ts';
import { TAGS } from '../tags.ts';

test('adds the selected engines and devices, with once-per-run projects', () => {
    const config = defineConfig({
        api: { example: {} },
        ui: {},
        projects: [{ name: 'setup', testMatch: 'setup.ts' }],
        browsers: ['firefox', 'iPhone 15', 'chrome', 'firefox'],
    });
    const projects = config.projects ?? [];
    expect(projects.map(({ name }) => name)).toEqual([
        'setup',
        'api',
        'accessibility',
        'lighthouse',
        'firefox',
        'iPhone 15',
        'chrome',
    ]);
    expect(projects.find(({ name }) => name === 'api')?.use).toBeUndefined();
    expect(projects.find(({ name }) => name === 'accessibility')?.use).toMatchObject({
        browserName: 'firefox',
    });
    expect(projects.find(({ name }) => name === 'lighthouse')?.use).toMatchObject({
        browserName: 'chromium',
    });
    expect(projects.find(({ name }) => name === 'iPhone 15')?.use).toMatchObject({
        browserName: 'webkit',
        isMobile: true,
    });
    expect(projects.find(({ name }) => name === 'chrome')?.use).toMatchObject({
        browserName: 'chromium',
        channel: 'chrome',
    });
    const excluded = [projects.find(({ name }) => name === 'firefox')?.grepInvert ?? []].flat();
    for (const tag of [TAGS.layer.api, TAGS.check.accessibility, TAGS.check.performance]) {
        expect(excluded.some((pattern) => pattern.test(tag))).toBe(true);
    }
});

test('omits Lighthouse when no Chromium-based browser is selected', () => {
    const config = defineConfig({ ui: {}, browsers: ['firefox'] });
    expect(config.projects?.map(({ name }) => name)).toEqual(['accessibility', 'firefox']);
});

test('refuses a browser project that would conflict with an existing name', () => {
    expect(() => defineConfig({ projects: [{ name: 'firefox' }], browsers: ['firefox'] })).toThrow(
        'Playwright project "firefox" already exists',
    );
});

test('refuses a misspelt device in JavaScript as well as TypeScript', () => {
    // @ts-expect-error Playwright's fallback string index must not accept unknown device names.
    expect(() => defineConfig({ browsers: ['iPhnoe 15'] })).toThrow('Did you mean "iPhone 15"?');
});

test('keeps small-screen tests in the first browser when axe checks are disabled', () => {
    const config = defineConfig({ ui: { accessibility: false }, browsers: ['firefox', 'webkit'] });
    expect(config.projects?.find(({ name }) => name === 'accessibility')?.use).toMatchObject({
        browserName: 'firefox',
    });
});

test('keeps tagged tests in the browsers when their own project is turned off', () => {
    const config = defineConfig({
        ui: { accessibility: false, smallScreens: false, keyboard: false, lighthouse: false },
        browsers: ['firefox'],
    });
    expect(config.projects?.map(({ name }) => name)).toEqual(['firefox']);
    const excluded = [config.projects?.[0]?.grepInvert ?? []].flat();
    for (const tag of [TAGS.check.accessibility, TAGS.check.performance]) {
        expect(excluded.some((pattern) => pattern.test(tag))).toBe(false);
    }
});
