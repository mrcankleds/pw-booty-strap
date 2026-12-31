import { describe, expect, test } from 'bun:test';
import * as z from 'zod';
import { completeBody } from './mock-body.ts';

/** A schema with a kind of everything that has a rule of its own. */
const ORDER = z.object({
    id: z.int().min(10),
    status: z.enum(['new', 'shipped']),
    customer: z.object({ firstName: z.string(), email: z.email(), vip: z.boolean() }),
    lines: z.array(z.object({ sku: z.string().regex(/^[A-Z]\d$/u), count: z.int() })),
    createdAt: z.iso.datetime({ offset: true }),
    key: z.uuid(),
    note: z.string().optional(),
});

/** Completes a body, and checks it as a mock does. */
async function served(schema: z.ZodType, given?: unknown): Promise<unknown> {
    const body = completeBody(schema, given);
    await schema.parseAsync(body);
    return body;
}

describe('a mock body', () => {
    test('is made from the schema when it is left out, and is the same each time', async () => {
        const body = await served(ORDER);
        expect(body).toEqual({
            id: 10,
            status: 'new',
            customer: { firstName: 'First name', email: 'test@example.com', vip: true },
            lines: [{ sku: 'A1', count: 1 }],
            createdAt: '2030-01-15T10:00:00Z',
            key: '00000000-0000-4000-8000-000000000001',
        });
        expect(await served(ORDER)).toEqual(body);
    });

    test('keeps what is given, at any depth', async () => {
        const given = { status: 'shipped', customer: { firstName: 'Ada' }, note: 'Fragile' };
        expect(await served(ORDER, given)).toMatchObject({
            id: 10,
            status: 'shipped',
            customer: { firstName: 'Ada', email: 'test@example.com' },
            note: 'Fragile',
        });
    });

    test('has an item for each that is given, and they differ', async () => {
        const list = z.array(z.object({ id: z.int(), name: z.string(), key: z.uuid() }));
        const body = await served(list, [{}, { name: 'Ada' }, {}]);
        expect(body).toMatchObject([
            { id: 1, name: 'Name' },
            { id: 2, name: 'Ada' },
            { id: 3, name: 'Name 3', key: '00000000-0000-4000-8000-000000000003' },
        ]);
        expect(await served(list, [])).toEqual([]);
    });

    test('has every field when the schema does not say which it needs', async () => {
        const schema = z.object({ name: z.string().optional(), age: z.int().optional() });
        expect(await served(schema)).toEqual({ name: 'Name', age: 1 });
        expect(await served(schema, { age: undefined })).toEqual({ name: 'Name', age: 1 });
    });

    test('follows the alternative that suits what is given', async () => {
        const card = z.object({ type: z.literal('card'), last4: z.string().length(4) });
        const bank = z.object({ type: z.literal('bank'), iban: z.string().min(15) });
        const schema = z.object({ id: z.int(), paid: z.union([card, bank]) });
        expect(await served(schema)).toEqual({ id: 1, paid: { type: 'card', last4: 'Last' } });
        expect(await served(schema, { paid: { type: 'bank' } })).toEqual({
            id: 1,
            paid: { type: 'bank', iban: 'Ibanxxxxxxxxxxx' },
        });
        expect(await served(schema, { paid: { iban: 'GB00 0000 0000 00' } })).toMatchObject({
            paid: { type: 'bank' },
        });
        await expect(served(schema, { paid: { type: 'cash' } })).rejects.toThrow('paid');
    });

    test('combines the parts of an object, with a choice between some of them', async () => {
        const schema = z
            .object({ id: z.int() })
            .and(z.union([z.object({ cat: z.string() }), z.object({ dog: z.string() })]));
        expect(await served(schema, { dog: 'Rex' })).toEqual({ id: 1, dog: 'Rex' });
    });

    test('ends where a schema refers to itself', async () => {
        const node = z.object({
            name: z.string(),
            get children() {
                return z.array(node);
            },
            get parent() {
                return node.nullable();
            },
        });
        expect(await served(node, { children: [{ name: 'Leaf' }] })).toEqual({
            name: 'Name',
            children: [{ name: 'Leaf', children: [], parent: null }],
            parent: null,
        });
    });

    test('is empty for an answer without content, and `null` stays as it is', async () => {
        expect(await served(z.unknown())).toBeUndefined();
        expect(await served(z.object({ a: z.string().nullable() }), { a: null })).toEqual({
            a: null,
        });
    });

    test('is left alone by a schema that is not one of Zod', () => {
        const schema = { parseAsync: async (data: unknown) => Promise.resolve(data) };
        expect(completeBody(schema, { a: 1 })).toEqual({ a: 1 });
    });

    test('fails its check when a needed text has a pattern that is not met', async () => {
        const schema = z.object({ code: z.string().regex(/^XQ-\d{5}-Z$/u), name: z.string() });
        await expect(served(schema)).rejects.toThrow('code');
        expect(await served(schema, { code: 'XQ-12345-Z' })).toEqual({
            code: 'XQ-12345-Z',
            name: 'Name',
        });
    });
});
