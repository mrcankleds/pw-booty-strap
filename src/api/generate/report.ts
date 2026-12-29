// What `generate-api` says about the files that it wrote and deleted.

import { TEST_DATA_FILE } from '../../lib/settings/index.ts';
import { changesReport, type IFileChanges } from '../../lib/process/index.ts';

/**
 * Says what a run did, and where the user's own values go.
 *
 * @param changes - What it wrote and deleted.
 * @returns The message.
 *
 * @internal
 */
export function reportOf(changes: IFileChanges): string {
    const testData = changes.written.filter((file) => file.endsWith(TEST_DATA_FILE));
    return [
        changesReport(changes),
        ...testData.map((file) => `\nPut your own values for the generated tests in ${file}.`),
    ].join('\n');
}
