// What `generate-api` says about the files that it wrote and deleted.

import { TEST_DATA_FILE } from '../../lib/settings/index.ts';
import { changesReport, type IFileChanges } from '../../lib/process/index.ts';
import { isRecord, listOf } from '../../lib/values/index.ts';

/** Says how to get tests, to somebody who may expect them. */
const NO_TESTS = `
No tests were written. To get them, set \`cleanUp: true\` and \`generateTests: true\` in \`apiOptions\`.
They create and delete data, so use a test environment. Set \`generateTests: false\` to hide this.`;

/**
 * Whether the config leaves open if tests are wanted.
 *
 * @param settings - `api` and `apiOptions`, as given to `defineConfig`.
 * @returns `true` when `generateTests` is not set.
 */
function saysNothingOfTests(settings: unknown): boolean {
    const options = isRecord(settings) ? settings['apiOptions'] : undefined;
    return !isRecord(options) || options['generateTests'] === undefined;
}

/**
 * Says what a run did, and where the user's own values go.
 *
 * @param changes - What it wrote and deleted.
 * @param settings - `api` and `apiOptions`, as given to `defineConfig`.
 * @returns The message.
 *
 * @internal
 */
export function reportOf(changes: IFileChanges, settings: unknown): string {
    const testData = changes.written.filter((file) => file.endsWith(TEST_DATA_FILE));
    return listOf(
        changesReport(changes),
        ...testData.map((file) => `\nPut your own values for the generated tests in ${file}.`),
        saysNothingOfTests(settings) && NO_TESTS,
    ).join('\n');
}
