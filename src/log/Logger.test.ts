import { afterEach, describe, expect, test } from 'bun:test';
import { LOG_LEVEL_ENV } from './settings.ts';
import { Logger } from './Logger.ts';
import type { ILogSink, TLogLevel } from './settings.ts';

/** A sink that records what is written to each stream. */
function memorySink(): ILogSink & { readonly outLines: string[]; readonly errLines: string[] } {
    const outLines: string[] = [];
    const errLines: string[] = [];
    return {
        outLines,
        errLines,
        out: (line) => outLines.push(line),
        err: (line) => errLines.push(line),
    };
}

/** Writes one message at every level. */
function logEverything(logger: Logger): void {
    logger.error('e');
    logger.warn('w');
    logger.info('i');
    logger.debug('d');
}

const ORIGINAL = process.env[LOG_LEVEL_ENV];
afterEach(() => {
    Reflect.deleteProperty(process.env, LOG_LEVEL_ENV);
    if (ORIGINAL !== undefined) {
        process.env[LOG_LEVEL_ENV] = ORIGINAL;
    }
});

describe('Logger levels', () => {
    const cases: readonly (readonly [TLogLevel, number, number])[] = [
        ['silent', 0, 0],
        ['error', 0, 1],
        ['warn', 0, 2],
        ['info', 1, 2],
        ['debug', 1, 3],
    ];
    test.each(cases)('%s shows %i stdout and %i stderr lines', (level, outCount, errCount) => {
        const sink = memorySink();
        logEverything(new Logger({ level, sink }));
        expect(sink.outLines).toHaveLength(outCount);
        expect(sink.errLines).toHaveLength(errCount);
    });

    test('info is written to stdout as given, with one newline', () => {
        const sink = memorySink();
        new Logger({ level: 'info', sink }).info('hello\n');
        expect(sink.outLines).toEqual(['hello\n']);
    });

    test('debug lines are prefixed and go to stderr', () => {
        const sink = memorySink();
        new Logger({ level: 'debug', sink }).debug('detail');
        expect(sink.errLines).toEqual(['[pw-booty-strap] detail\n']);
    });

    test('setLevel changes what is shown', () => {
        const sink = memorySink();
        const logger = new Logger({ level: 'info', sink });
        logger.setLevel('debug');
        logger.debug('now visible');
        expect(sink.errLines).toHaveLength(1);
    });
});

describe('Logger output', () => {
    test('never sends control characters to the terminal, at any level', () => {
        const sink = memorySink();
        const logger = new Logger({ level: 'debug', sink });
        for (const one of [logger, logger.child('scope')]) {
            one.error('\u001B[2J');
            one.warn('\u001B[2J');
            one.info('\u001B[2J');
            one.debug('\u001B[2J');
        }
        const lines = [...sink.outLines, ...sink.errLines];
        expect(lines).toHaveLength(8);
        for (const line of lines) {
            expect(line).toContain(String.raw`\u001b[2J`);
            expect(line).not.toContain('\u001B');
        }
    });
});

describe('Logger environment', () => {
    test('uses a valid level from the environment', () => {
        process.env[LOG_LEVEL_ENV] = 'debug';
        expect(new Logger({ sink: memorySink() }).level).toBe('debug');
    });

    test('defaults to info when the variable is unset', () => {
        Reflect.deleteProperty(process.env, LOG_LEVEL_ENV);
        expect(new Logger({ sink: memorySink() }).level).toBe('info');
    });

    test('an invalid value warns once and falls back to info', () => {
        process.env[LOG_LEVEL_ENV] = 'loud';
        const sink = memorySink();
        const logger = new Logger({ sink });
        logger.info('x');
        logger.info('y');
        expect(logger.level).toBe('info');
        expect(sink.errLines).toHaveLength(1);
        expect(sink.errLines[0]).toContain('"loud"');
    });
});

describe('Logger children', () => {
    test('debug and warn lines carry the scope, info stays plain', () => {
        const sink = memorySink();
        const child = new Logger({ level: 'debug', sink }).child('files');
        child.debug('a');
        child.warn('b');
        child.info('c');
        expect(sink.errLines).toEqual(['[pw-booty-strap:files] a\n', '[pw-booty-strap:files] b\n']);
        expect(sink.outLines).toEqual(['c\n']);
    });

    test('a child follows later level changes of its parent', () => {
        const sink = memorySink();
        const root = new Logger({ level: 'info', sink });
        const child = root.child('x');
        root.setLevel('debug');
        child.debug('seen');
        expect(sink.errLines).toHaveLength(1);
    });
});
