// Runs the commands that install a project, for `--install`.

import { messageOf } from '../../lib/values/index.ts';
import { spawn } from 'node:child_process';
import { commandText } from '../../lib/process/index.ts';
import { LOGGER } from '../../log/index.ts';

/**
 * A program and its arguments.
 *
 * @internal
 */
export type TCommand = readonly string[];

/**
 * What the user typed that decides which commands run and which are printed.
 *
 * @internal
 */
export interface IInstallRequest {
    /** The directory argument as typed, or `undefined` when none was given. */
    readonly directory: string | undefined;
    /** Whether `--install` was given. */
    readonly isInstalling: boolean;
}

/** Runs a command in a folder and gives its exit code. */
type TStart = (command: TCommand, folder: string) => Promise<number>;

/** How far the commands got. */
interface IProgress {
    /** The commands that still have to run, starting with the one that failed. */
    readonly left: readonly TCommand[];
    /** What went wrong, if anything did. */
    readonly problem?: string;
}

/**
 * Settings that npm passes on to the programs it starts. After `npx -p pw-booty-strap ...` they
 * would make the `npx` of a later step look for this package instead of its own.
 */
const NPX_SETTINGS: ReadonlySet<string> = new Set(['npm_config_package', 'npm_config_call']);

/**
 * Writes a command for `cmd`, which Windows needs because `npm` and others are batch files there.
 *
 * @remarks
 * Each argument is quoted for the program. The `^` before every special character, the quotes
 * included, then makes `cmd` hand all of it over as it is, so that it expands no `%NAME%` and runs
 * nothing after an `&`.
 *
 * @param command - The command. No word holds a double quote, which Windows paths cannot have.
 * @returns The arguments of `cmd`.
 *
 * @internal
 */
export function windowsArguments(command: TCommand): readonly string[] {
    const [program = '', ...args] = command;
    const words = args.map((word) => `"${word}"`.replace(/[()[\]%!^"`<>&|;, *?]/gu, '^$&'));
    return ['/d', '/s', '/c', `"${[program, ...words].join(' ')}"`];
}

/**
 * Runs a command and shows what it prints. No shell interprets the arguments.
 *
 * @param command - The command.
 * @param folder - The folder to run it in.
 * @returns Its exit code.
 * @throws The error of the system when the program cannot be started.
 */
async function startCommand(command: TCommand, folder: string): Promise<number> {
    const isWindows = process.platform === 'win32';
    const [program = '', ...args] = command;
    const child = spawn(
        isWindows ? (process.env['ComSpec'] ?? 'cmd.exe') : program,
        isWindows ? windowsArguments(command) : args,
        {
            cwd: folder,
            stdio: 'inherit',
            windowsVerbatimArguments: isWindows,
            env: {
                ...Object.fromEntries(
                    Object.entries(process.env).filter(([name]) => !NPX_SETTINGS.has(name)),
                ),
                // `cmd` would otherwise prefer an `npm.cmd` in the project to the real one.
                ...(isWindows ? { NoDefaultCurrentDirectoryInExePath: '1' } : {}),
            },
        },
    );
    return new Promise((done, fail) => {
        child.once('error', fail);
        child.once('close', (code) => {
            done(code ?? 1);
        });
    });
}

/**
 * Runs commands one after another and stops at the first that fails.
 *
 * @param commands - The commands.
 * @param folder - The absolute folder to run them in.
 * @param start - Runs one command. Tests replace it.
 * @returns How far they got.
 *
 * @internal
 */
export async function runCommands(
    commands: readonly TCommand[],
    folder: string,
    start: TStart = startCommand,
): Promise<IProgress> {
    for (const [index, command] of commands.entries()) {
        const text = commandText(command);
        const left = commands.slice(index);
        LOGGER.info(`\n$ ${text}`);
        try {
            const code = await start(command, folder);
            if (code !== 0) {
                return { left, problem: `Failed with exit code ${String(code)}: ${text}` };
            }
        } catch (error: unknown) {
            const reason = messageOf(error);
            const [program = ''] = command;
            return {
                left,
                problem: `Could not start: ${text}\n${reason}. Is ${program} installed?`,
            };
        }
    }
    return { left: [] };
}

/**
 * Prints the commands that would run, for `--dry-run`.
 *
 * @param commands - The commands.
 *
 * @internal
 */
export function previewCommands(commands: readonly TCommand[]): void {
    LOGGER.info(
        commands.length === 0
            ? '\nNothing to install.'
            : `\nWould run:\n${commands.map((command) => `  ${commandText(command)}`).join('\n')}`,
    );
}

/**
 * Reports a failed command, after the steps that are left.
 *
 * @param problem - What went wrong, from {@link runCommands}, or `undefined` for nothing.
 * @returns The process exit code.
 *
 * @internal
 */
export function reportProblem(problem: string | undefined): number {
    if (problem === undefined) {
        return 0;
    }
    LOGGER.error(`${problem}\nYour files are in place. Fix the problem, then run the steps above.`);
    return 1;
}
