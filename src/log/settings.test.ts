import { describe, expect, spyOn, test } from 'bun:test';
import { isLogLevel, PROCESS_SINK } from './settings.ts';

describe('PROCESS_SINK', () => {
    test('writes out lines to stdout and err lines to stderr', () => {
        const out = spyOn(process.stdout, 'write').mockReturnValue(true);
        const err = spyOn(process.stderr, 'write').mockReturnValue(true);
        try {
            PROCESS_SINK.out('to-out\n');
            PROCESS_SINK.err('to-err\n');
            expect(out).toHaveBeenCalledWith('to-out\n');
            expect(err).toHaveBeenCalledWith('to-err\n');
        } finally {
            out.mockRestore();
            err.mockRestore();
        }
    });
});

describe('isLogLevel', () => {
    test('accepts every known level', () => {
        for (const level of ['silent', 'error', 'warn', 'info', 'debug']) {
            expect(isLogLevel(level)).toBe(true);
        }
    });

    test('rejects anything else', () => {
        expect(isLogLevel('loud')).toBe(false);
        expect(isLogLevel(undefined)).toBe(false);
    });
});
