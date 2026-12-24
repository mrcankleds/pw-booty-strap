import { describe, expect, test } from 'bun:test';
import { answers, filesOf, json, NAMED, specOf, TOY, TOYS } from '../testing/index.ts';

describe('requests that must be refused', () => {
    const secured = {
        security: [{ token: [] }],
        parameters: [{ name: 'year', in: 'query', required: true, schema: { type: 'integer' } }],
    };

    test('are sent without credentials where a sign-in is needed', () => {
        const post = {
            ...secured,
            operationId: 'addToy',
            requestBody: json(NAMED),
            responses: answers(201, TOY),
        };
        const get = { security: [{ token: [] }], operationId: 'listToys', responses: answers(200) };
        const spec = specOf({ ...TOYS, '/toys': { post, get } }, '/toys', 'access');
        expect(spec).toContain('{ ...(await addToyOptions({ api })), anonymous: true }');
        expect(spec).toContain('is not 401 or 403`).toContain(status);');
        const reading = specOf({ ...TOYS, '/toys': { get } }, '/toys', 'no-changes');
        expect(reading).toContain('toys.get.raw({ anonymous: true })');
    });

    test('are not written when the schema lets anybody in', () => {
        const get = {
            security: [{ token: [] }, {}],
            operationId: 'listToys',
            responses: answers(200),
        };
        expect([...filesOf({ '/toys': { get } }, '/toys').keys()]).not.toContain('access.spec.ts');
    });

    test.each([
        [{ type: 'integer', maximum: 9_000_000_000 }, '2147483647'],
        [{ type: 'string', format: 'uuid' }, 'crypto.randomUUID()'],
        [{ type: 'string', maxLength: 20 }, "uniqueText('missing', 20)"],
        [{ type: 'string' }, "uniqueText('missing')"],
    ])('ask for something unknown, as an identifier like %p', (schema, code) => {
        const item = { name: 'id', in: 'path', required: true, schema };
        const get = { operationId: 'getToy', responses: answers(200, TOY) };
        const files = filesOf({ ...TOYS, '/toys/{id}': { parameters: [item], get } }, '/toys');
        expect([...files.values()].join('')).toContain(`toys.get.raw(${code})`);
    });

    test('do not guess an identifier whose form only the API knows', () => {
        for (const schema of [
            { type: 'string', format: 'isbn' },
            { type: 'string', pattern: '^T' },
            { type: 'string', enum: ['a'] },
        ]) {
            const item = { name: 'id', in: 'path', required: true, schema };
            const get = { operationId: 'getToy', responses: answers(200, TOY) };
            const files = filesOf({ ...TOYS, '/toys/{id}': { parameters: [item], get } }, '/toys');
            expect([...files.values()].join('')).not.toContain('with an unknown id');
        }
    });
});
