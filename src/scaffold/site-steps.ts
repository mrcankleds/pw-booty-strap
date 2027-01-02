// What a new project says about testing the user's own site and API, once its examples work.

import { commandText } from '../lib/process/index.ts';
import { listOf } from '../lib/values/index.ts';
import {
    PACKAGE_MANAGER_COMMANDS,
    type IScaffoldOptions,
    type TPackageManager,
} from './options.ts';
import { API_GENERATE, UI_GENERATE } from './templates.ts';

/**
 * Says how to go on from the example to the user's own API.
 *
 * @param packageManager - The package manager of the project.
 * @returns The text.
 */
const apiSteps = (packageManager: TPackageManager): string =>
    [
        'Then test your own API:',
        '  - In playwright.config.ts, replace the example with the schema and the baseUrl of your API',
        '  - Delete tests/example-api.spec.ts and tests/api/example/',
        '  - Write the client, then call it in a new test:',
        `      ${commandText([packageManager, 'run', API_GENERATE.script])}`,
    ].join('\n');

/**
 * Says how to go on from the example to a page of the user's own site.
 *
 * @param options - The options the project was created with.
 * @returns The text: the commands that draft and test a page with `--pom`, and otherwise the line that
 * opens one.
 */
function siteSteps(options: IScaffoldOptions): string {
    const { packageManager, pom, url } = options;
    // Only an address with a path ends with a slash, and there `/login` would leave that path.
    const hasPath = url?.endsWith('/') === true;
    const start = hasPath ? './' : '/';
    const { exec } = PACKAGE_MANAGER_COMMANDS[packageManager];
    const shown = (...words: readonly string[]): string => `      ${commandText(words)}`;
    return listOf(
        'Then test your own site:',
        url === undefined && '  - Set BASE_URL in env.ts to its address',
        '  - Start it first if it runs on your machine',
        pom
            ? [
                  `  - Draft a page object, with one of your pages in place of ${start}login:`,
                  shown(...exec.split(' '), 'pw-booty-strap', 'draft', `${start}login`),
                  '  - Check that no name in the new file is private, then write its tests and run them:',
                  shown(packageManager, 'run', UI_GENERATE.script),
                  shown(packageManager, 'run', 'test'),
              ]
            : `  - Open a page in a new test with: await page.goto('${start}');`,
        hasPath && '  - Keep the ./ of each page, because your address has a path',
    ).join('\n');
}

/**
 * Says how to go on from the examples of a new project to what the user wants to test.
 *
 * @param options - The options the project was created with.
 * @returns The text: about the site, the API, or both. With only an API it leaves out the site, unless the
 * user gave its address.
 *
 * @internal
 */
export function ownSteps(options: IScaffoldOptions): string {
    const { api, packageManager, pom, url } = options;
    return listOf(
        (!api || pom || url !== undefined) && siteSteps(options),
        api && apiSteps(packageManager),
    ).join('\n\n');
}
