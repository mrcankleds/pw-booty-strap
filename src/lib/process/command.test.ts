import { afterAll, afterEach, beforeEach, describe, expect, spyOn, test } from 'bun:test';
import { LOGGER } from '../../log/index.ts';
import { rejectionOf } from '../testing/rejection-of.ts';
import { COMMON_OPTIONS, fileList, logWarnings, runCommand, startCommand } from './command.ts';

const LEVEL = LOGGER.level;
const LOGGED: string[] = [];
const SPIES = (['error', 'warn', 'info'] as const).map((level) =>
    spyOn(LOGGER, level).mockImplementation((message) => {
        LOGGED.push(`${level}: ${message}`);
    }),
);
beforeEach(() => {
    LOGGED.length = 0;
});
afterEach(() => {
    LOGGER.setLevel(LEVEL);
});
afterAll(() => {
    for (const spy of SPIES) {
        spy.mockRestore();
    }
});

/** Runs a command that gives the length of `--name` as its exit code, and fails without one. */
const run = async (...argv: readonly string[]): Promise<number> =>
    runCommand(argv, {
        options: {
            name: { type: 'string' },
            ...COMMON_OPTIONS,
        },
        help: 'Usage: example',
        run: async ({ name }) => {
            await Promise.resolve();
            if (name === undefined) {
                throw new Error('--name is missing', { cause: new Error('secret') });
            }
            return name.length;
        },
    });

describe('startCommand', () => {
    test('leaves an error of the command to the caller', async () => {
        const failing = startCommand([], {
            options: COMMON_OPTIONS,
            help: '',
            run: async () => Promise.reject(new Error('No such folder')),
        });
        expect(await rejectionOf(failing)).toBe('No such folder');
        expect(LOGGED).toEqual([]);
    });

    test('lets the command explain wrong arguments first', async () => {
        const mistyped = startCommand(['--nane'], {
            options: COMMON_OPTIONS,
            help: '',
            onUsageError: () => {
                throw new Error('Did you mean generate?');
            },
            run: async () => Promise.resolve(0),
        });
        expect(await rejectionOf(mistyped)).toBe('Did you mean generate?');
        expect(LOGGED).toEqual([]);
    });
});

describe('runCommand', () => {
    test('passes the flags on and gives the exit code of the command', async () => {
        expect(await run('--name', 'four')).toBe(4);
        expect(LOGGED).toEqual([]);
    });

    test('prints its help without running', async () => {
        expect(await run('-h')).toBe(0);
        expect(LOGGED).toEqual(['info: Usage: example']);
    });

    test('reports an error of the command', async () => {
        expect(await run()).toBe(1);
        expect(LOGGED).toEqual(['error: --name is missing']);
    });

    test('shows the stack of an error with --verbose, but not its cause', async () => {
        const debug = spyOn(LOGGER, 'debug').mockImplementation((message) => {
            LOGGED.push(`debug: ${message}`);
        });
        await run('--verbose');
        debug.mockRestore();
        expect(LOGGED.join()).toContain('command.test.ts');
        expect(LOGGED.join()).not.toContain('secret');
    });

    test('explains a flag that does not exist', async () => {
        expect(await run('--nane=x')).toBe(2);
        expect(LOGGED.join()).toContain('Did you mean --name?');
        expect(LOGGED.join()).toContain('Run with --help for usage.');
    });

    test('--verbose shows diagnostic detail', async () => {
        await run('--verbose', '--name', 'x');
        expect(LOGGER.level).toBe('debug');
    });
});

test('logWarnings marks each warning', () => {
    logWarnings(['one', 'two']);
    expect(LOGGED).toEqual(['warn: warning: one', 'warn: warning: two']);
});

test('fileList counts the files', () => {
    expect(fileList('Wrote', ['a.ts'])).toBe('Wrote 1 file:\n  a.ts');
    expect(fileList('Wrote', ['a.ts', 'b.ts'])).toBe('Wrote 2 files:\n  a.ts\n  b.ts');
});
