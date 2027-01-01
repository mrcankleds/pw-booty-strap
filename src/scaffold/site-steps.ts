// What a new project says about testing the user's own site, once its example works.

import { commandText } from '../lib/process/index.ts';
import { listOf } from '../lib/values/index.ts';
import { PACKAGE_MANAGER_COMMANDS, type IScaffoldOptions } from './options.ts';
import { UI_GENERATE } from './templates.ts';

/**
 * Says how to go on from the example to a page of the user's own site.
 *
 * @param options - The options the project was created with.
 * @returns The text: the commands that draft and test a page with `--pom`, and otherwise the line that
 * opens one.
 *
 * @internal
 */
export function siteSteps(options: IScaffoldOptions): string {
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
