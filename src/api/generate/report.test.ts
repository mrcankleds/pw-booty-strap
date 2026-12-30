import { describe, expect, test } from 'bun:test';
import { reportOf } from './report.ts';

/** A config that has decided about tests. */
const SETTINGS = { apiOptions: { generateTests: false } };

describe('the report of generate-api', () => {
    test('says when nothing changed', () => {
        expect(reportOf({ written: [], deleted: [] }, SETTINGS)).toBe('Everything is up to date.');
    });

    test('counts deletions apart from what it wrote', () => {
        expect(reportOf({ written: ['a.ts'], deleted: ['b.ts'] }, SETTINGS)).toBe(
            'Wrote 1 file:\n  a.ts\nDeleted 1 file:\n  b.ts',
        );
    });

    test('points at a new file for the values of the user', () => {
        expect(reportOf({ written: ['api/shop/test-data.ts'], deleted: [] }, SETTINGS)).toContain(
            'Put your own values for the generated tests in api/shop/test-data.ts.',
        );
    });

    test.each([{}, { apiOptions: {} }, { apiOptions: { output: 'api' } }])(
        'says how to get tests when the config does not mention them: %j',
        (settings) => {
            const report = reportOf({ written: ['a.ts'], deleted: [] }, settings);
            expect(report).toContain('No tests were written.');
            expect(report).toContain('`generateTests: true`');
        },
    );

    test.each([true, false, { limits: false }])(
        'does not mention tests when `generateTests` is %j',
        (generateTests) => {
            const settings = { apiOptions: { cleanUp: true, generateTests } };
            expect(reportOf({ written: [], deleted: [] }, settings)).not.toContain('No tests');
        },
    );
});
