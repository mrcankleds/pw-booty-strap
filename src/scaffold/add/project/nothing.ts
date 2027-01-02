import type { TPartialAddition } from '../add.ts';

/** An addition that changes nothing, to build others from. @internal */
export const NOTHING: TPartialAddition = {
    files: [],
    dependencies: [],
    outdated: [],
    scripts: [],
    commandsToRun: [],
    edits: [],
    notes: [],
};
