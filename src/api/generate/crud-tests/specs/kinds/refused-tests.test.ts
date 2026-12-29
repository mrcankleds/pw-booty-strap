import { describe, expect, test } from 'bun:test';
import type { IRefusalStatuses } from '../../../../../define-config.ts';
import { answers, filesOf, inputOf, json, NAMED, specOf, TOY, TOYS } from '../../testing/index.ts';
import { emitSpecs } from '../index.ts';

describe('the statuses that count as a refusal', () => {
    const id = { name: 'id', in: 'path', required: true, schema: { type: 'integer' } };
    const post = {
        security: [{ token: [] }],
        operationId: 'addToy',
        requestBody: json(NAMED),
        responses: { ...answers(201, TOY), ...answers(400) },
    };
    const get = { operationId: 'getToy', responses: answers(200, TOY) };
    const remove = { operationId: 'deleteToy', responses: { ...answers(204), ...answers(410) } };
    const paths = { '/toys': { post }, '/toys/{id}': { parameters: [id], get, delete: remove } };
    const written = (refusals?: IRefusalStatuses): string => {
        const input = inputOf(paths, undefined, refusals);
        return input.models.flatMap((model) => [...emitSpecs(input, model).values()]).join('');
    };

    test('are the usual ones that the schema declares', () => {
        const specs = written();
        expect(specs).toContain('expect(status).toBe(400);');
        expect(specs).toContain('expect([401, 403], ');
        expect(specs).toContain('expect(status).toBe(404);');
        expect(specs).toContain('expect([404, 410], ');
        expect(specs).not.toContain('toys.delete.raw(2147483647)');
    });

    test('are those of the config, whatever the schema declares', () => {
        const specs = written({ brokenValues: [400, 409], noSignIn: [404], unknownId: [410] });
        expect(specs).toContain('expect([400, 409], ');
        expect(specs).not.toContain('401');
        expect(specs).not.toContain('[404, 410]');
        expect(specs).toContain('expect(status).toBe(410);');
        expect(specs).toContain('toys.delete.raw(2147483647)');
    });

    test('stay the usual ones for a kind without a setting', () => {
        const specs = written({ brokenValues: [409] });
        expect(specs).toContain('expect(status).toBe(409);');
        expect(specs).toContain('expect([401, 403], ');
        expect(specs).toContain('expect(status).toBe(404);');
    });
});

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
