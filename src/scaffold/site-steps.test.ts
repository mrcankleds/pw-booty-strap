import { expect, test } from 'bun:test';
import { resolveOptions, type IRawOptions } from './options.ts';
import { siteSteps } from './site-steps.ts';

/** The advice for a new project with these flags. */
const stepsFor = (flags: Omit<IRawOptions, 'targetDir'>): string =>
    siteSteps(resolveOptions({ targetDir: 'demo', packageManager: 'npm', ...flags }));

test('goes from a page of the site to its tests, also with other layers', () => {
    const url = 'http://localhost:3000';
    const steps = stepsFor({ pom: true, url });

    expect(steps).toBe(`Then test your own site:
  - Start it first if it runs on your machine
  - Draft a page object, with one of your pages in place of /login:
      npx pw-booty-strap draft /login
  - Check that no name in the new file is private, then write its tests and run them:
      npm run ui:generate
      npm run test`);
    expect(stepsFor({ pom: true, api: true, auth: true, url })).toBe(steps);
});

test.each([
    ['pnpm', 'pnpm exec', 'pnpm run'],
    ['yarn', 'yarn', 'yarn run'],
    ['bun', 'bunx', 'bun run'],
])('uses the commands of %s', (packageManager, exec, run) => {
    const steps = stepsFor({ pom: true, packageManager });
    expect(steps).toContain(`      ${exec} pw-booty-strap draft /login\n`);
    expect(steps).toContain(`      ${run} ui:generate\n      ${run} test`);
});

test('shows how to open a page without page objects, and where the address goes', () => {
    expect(stepsFor({})).toBe(`Then test your own site:
  - Set BASE_URL in env.ts to its address
  - Start it first if it runs on your machine
  - Open a page in a new test with: await page.goto('/');`);
});

test('stays below the path of an address that has one', () => {
    const url = 'https://example.com/shop';
    const reason = '  - Keep the ./ of each page, because your address has a path';

    const drafted = stepsFor({ pom: true, url });
    expect(drafted).toContain('pw-booty-strap draft ./login\n');
    expect(drafted).toEndWith(reason);

    const opened = stepsFor({ url });
    expect(opened).toContain("await page.goto('./');");
    expect(opened).toEndWith(reason);
});
