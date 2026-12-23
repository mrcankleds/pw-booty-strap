import { describe, expect, test } from 'bun:test';
import { reportOf } from './report.ts';

describe('the report of generate-api', () => {
    test('says when nothing changed', () => {
        expect(reportOf({ written: [], deleted: [] })).toBe('Everything is up to date.');
    });

    test('counts deletions apart from what it wrote', () => {
        expect(reportOf({ written: ['a.ts'], deleted: ['b.ts'] })).toBe(
            'Wrote 1 file:\n  a.ts\nDeleted 1 file:\n  b.ts',
        );
    });

    test('points at a new file for the values of the user', () => {
        expect(reportOf({ written: ['api/shop/test-data.ts'], deleted: [] })).toContain(
            'Put your own values for the generated tests in api/shop/test-data.ts.',
        );
    });
});
