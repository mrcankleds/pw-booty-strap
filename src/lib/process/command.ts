// What the commands share: their flags, `--help`, `--verbose`, errors and reports.

import { parseArgs, type ParseArgsOptionsConfig } from 'node:util';
import { enableVerbose, LOGGER } from '../../log/index.ts';
import { flagSuggestion, messageOf } from '../values/index.ts';

/**
 * The flags that every command has. Those that open a project add `config` themselves.
 *
 * @internal
 */
export const COMMON_OPTIONS = {
    verbose: { type: 'boolean' },
    help: { type: 'boolean', short: 'h' },
} as const satisfies ParseArgsOptionsConfig;

/**
 * The values of the flags of a command, typed by its options.
 *
 * @typeParam TOptions - The options of the command.
 *
 * @internal
 */
export type TFlags<TOptions extends ParseArgsOptionsConfig> = ReturnType<
    typeof parseArgs<{ args: string[]; options: TOptions }>
>['values'];

/** What a command does. */
interface ICommand<TOptions extends ParseArgsOptionsConfig> {
    /** Its flags, as `parseArgs` takes them. */
    readonly options: TOptions;
    /** The text printed for `--help`. */
    readonly help: string;
    /** Whether it takes anything besides flags. Defaults to `false`. */
    readonly allowPositionals?: boolean;
    /** Called first when the arguments cannot be read. It can throw an error that explains more. */
    readonly onUsageError?: () => void;
    /** Does the work, and gives the exit code. */
    readonly run: (flags: TFlags<TOptions>, positionals: readonly string[]) => Promise<number>;
}

/**
 * Parses the flags of a command and runs it. What the command throws is for the caller, which
 * {@link runCommand} reports in the usual way.
 *
 * @typeParam TOptions - The options of the command.
 * @param argv - The arguments after the subcommand name.
 * @param command - What the command does.
 * @returns The exit code of the command, `0` after `--help` and `2` for usage errors.
 *
 * @internal
 */
export async function startCommand<const TOptions extends ParseArgsOptionsConfig>(
    argv: readonly string[],
    command: ICommand<TOptions>,
): Promise<number> {
    const { options, help, allowPositionals, onUsageError, run } = command;
    let flags: TFlags<TOptions>;
    let positionals: readonly string[];
    try {
        ({ values: flags, positionals } = parseArgs({
            args: [...argv],
            options,
            allowPositionals,
        }));
    } catch (error: unknown) {
        onUsageError?.();
        const problem = flagSuggestion(argv, Object.keys(options)) ?? messageOf(error);
        LOGGER.error(`${problem}\nRun with --help for usage.`);
        return 2;
    }
    if (Reflect.get(flags, 'verbose') === true) {
        enableVerbose();
    }
    if (Reflect.get(flags, 'help') === true) {
        LOGGER.info(help);
        return 0;
    }
    return run(flags, positionals);
}

/**
 * Parses the flags of a command, runs it and reports what it throws.
 *
 * @typeParam TOptions - The options of the command.
 * @param argv - The arguments after the subcommand name.
 * @param command - What the command does.
 * @returns The exit code of {@link startCommand}, or `1` when the command throws.
 *
 * @internal
 */
export async function runCommand<const TOptions extends ParseArgsOptionsConfig>(
    argv: readonly string[],
    command: ICommand<TOptions>,
): Promise<number> {
    try {
        return await startCommand(argv, command);
    } catch (error: unknown) {
        LOGGER.error(messageOf(error));
        // Never the cause: it can quote private data, such as a downloaded schema.
        if (error instanceof Error && error.stack !== undefined) {
            LOGGER.debug(error.stack);
        }
        return 1;
    }
}

/**
 * Logs each warning.
 *
 * @param warnings - The warnings.
 *
 * @internal
 */
export function logWarnings(warnings: readonly string[]): void {
    for (const warning of warnings) {
        LOGGER.warn(`warning: ${warning}`);
    }
}

/**
 * The files that a generation run changed.
 *
 * @internal
 */
export interface IFileChanges {
    /** The files created or changed, relative to the project root. */
    readonly written: readonly string[];
    /** The files deleted, relative to the project root. */
    readonly deleted: readonly string[];
}

/**
 * Lists files under a heading that counts them.
 *
 * @param verb - What happened to them, such as `Wrote`.
 * @param files - The files.
 * @returns The text, such as `Wrote 1 file:` with the file below it.
 *
 * @internal
 */
export function fileList(verb: string, files: readonly string[]): string {
    const noun = files.length === 1 ? 'file' : 'files';
    return `${verb} ${String(files.length)} ${noun}:${files.map((file) => `\n  ${file}`).join('')}`;
}

/**
 * Says which files a generation run wrote and deleted.
 *
 * @param changes - The files.
 * @returns The text: a list for each kind of change, or that there was none.
 *
 * @internal
 */
export function changesReport(changes: IFileChanges): string {
    const { written, deleted } = changes;
    const lists = [
        ...(written.length === 0 ? [] : [fileList('Wrote', written)]),
        ...(deleted.length === 0 ? [] : [fileList('Deleted', deleted)]),
    ];
    return lists.length === 0 ? 'Everything is up to date.' : lists.join('\n');
}
