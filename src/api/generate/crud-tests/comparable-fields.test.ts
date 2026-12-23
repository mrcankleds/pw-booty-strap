import { describe, expect, test } from 'bun:test';
import { comparableFields } from './comparable-fields.ts';

describe('the fields that a test compares', () => {
    const text = { type: 'string' };
    const list = (items: unknown) => ({ type: 'array', items });
    const nested = (properties: object) => ({ type: 'object', properties });

    test.each([
        ['the same type', text, text, true],
        ['another type', text, { type: 'integer' }, false],
        ['a list', list(text), list(text), true],
        ['a list of something else', list(text), list({ type: 'integer' }), false],
        ['an object', nested({ a: text }), nested({ a: text, b: text }), true],
        ['an object that loses a field', nested({ a: text }), nested({ b: text }), false],
        ['a time', { ...text, format: 'date-time' }, { ...text, format: 'date-time' }, false],
        ['a password', { ...text, writeOnly: true }, text, false],
        ['nothing', text, undefined, false],
    ])('%s', (_name, sent, received, isCompared) => {
        const to = received === undefined ? {} : { field: received };
        const { fields, isWhole } = comparableFields({}, nested({ field: sent }), nested(to));
        expect(fields).toEqual(isCompared ? ['field'] : []);
        expect(isWhole).toBe(isCompared);
    });

    test('leaves out what cannot be sent, and looks inside a wrapper', () => {
        const sent = nested({ id: { type: 'integer', readOnly: true }, name: text });
        expect(comparableFields({}, sent, nested({ data: nested({ name: text }) }))).toEqual({
            fields: ['name'],
            isWhole: true,
            wrapper: 'data',
        });
    });
});
