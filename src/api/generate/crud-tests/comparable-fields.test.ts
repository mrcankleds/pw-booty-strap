import { describe, expect, test } from 'bun:test';
import { SchemaReader } from '../analyse/SchemaReader.ts';
import { comparableFields } from './comparable-fields.ts';

/** Reads schemas that refer to nothing. */
const SCHEMAS = new SchemaReader({});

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
        const { fields, isWhole } = comparableFields(SCHEMAS, nested({ field: sent }), nested(to));
        expect(fields).toEqual(isCompared ? ['field'] : []);
        expect(isWhole).toBe(isCompared);
    });

    test('leaves out what cannot be sent, and looks inside a wrapper', () => {
        const sent = nested({ id: { type: 'integer', readOnly: true }, name: text });
        expect(comparableFields(SCHEMAS, sent, nested({ data: nested({ name: text }) }))).toEqual({
            fields: ['name'],
            isWhole: true,
            wrapper: 'data',
            sentIn: undefined,
        });
    });

    test('looks inside a wrapper of the request body too', () => {
        const item = nested({ name: text, at: { ...text, format: 'date-time' } });
        const inside = { fields: ['name'], isWhole: false, sentIn: 'data' };
        const sent = nested({ data: item });
        expect(comparableFields(SCHEMAS, sent, sent)).toEqual({ ...inside, wrapper: 'data' });
        expect(comparableFields(SCHEMAS, sent, item)).toEqual({ ...inside, wrapper: undefined });
        const line = nested({ quantity: text, item: nested({ name: text }) });
        expect(comparableFields(SCHEMAS, nested({ item: nested({ name: text }) }), line)).toEqual({
            fields: ['item'],
            isWhole: true,
            wrapper: undefined,
            sentIn: undefined,
        });
    });

    test('compares inside a wrapper that may be left out only when it is sent', () => {
        const item = nested({ name: text });
        const compared = (required: readonly string[]) =>
            comparableFields(SCHEMAS, { ...nested({ meta: text, data: item }), required }, item);
        expect(compared(['data'])).toMatchObject({ sentIn: 'data', isWhole: true });
        // Its type allows `undefined`, so a test cannot use it as it is.
        expect(compared([])).toMatchObject({ sentIn: 'data', isWhole: false, fields: ['name'] });
        expect(compared(['meta'])).toMatchObject({ sentIn: undefined, fields: [] });
    });
});
