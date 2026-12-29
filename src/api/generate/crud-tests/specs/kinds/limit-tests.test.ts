import { describe, expect, test } from 'bun:test';
import {
    answers,
    filesOf,
    idIn,
    json,
    NAMED,
    specOf,
    titlesOf,
    TOY,
    TOYS,
    type TPaths,
} from '../../testing/index.ts';

describe('values at a limit', () => {
    const limited = { ...NAMED, properties: { name: { type: 'string', maxLength: 9 } } };
    const change = (operationId: string) => ({
        operationId,
        requestBody: json(limited),
        responses: answers(200, TOY),
    });
    const paths: TPaths = {
        '/toys': {
            post: {
                operationId: 'addToy',
                requestBody: json(limited),
                responses: answers(201, TOY),
            },
        },
        '/toys/{id}': {
            ...idIn('id'),
            get: { operationId: 'getToy', responses: answers(200, TOY) },
            put: change('replaceToy'),
            patch: change('changeToy'),
        },
    };

    test('are sent with each method, and read again after a change', () => {
        const spec = specOf(paths, '/toys', 'validation');
        expect(titlesOf(spec).filter((title) => title.endsWith(' is accepted'))).toEqual([
            `POST /toys \${name} is accepted`,
            `\${method.toUpperCase()} /toys/{id} \${name} is accepted`,
        ]);
        expect(spec.match(/const ACCEPTED/gu)).toHaveLength(1);
        expect(spec).toContain("'with the longest name': { name: textOfLength(9) },");
        expect(spec).toContain("expect(answer.body).toMatchObject(pick(change, 'name'));");
        expect(spec).toContain("expect(await toys.get(id)).toMatchObject(pick(change, 'name'));");
    });

    test('are only checked by their status when the API does not give them back', () => {
        const post = { operationId: 'addToy', requestBody: json(limited), responses: answers(204) };
        const spec = specOf({ '/toys': { post } }, '/toys', 'validation');
        expect(spec).toContain('const ACCEPTED = {');
        expect(spec).toContain('expect(answer.status).toBe(204);');
        expect(spec).not.toContain('toMatchObject');
    });

    test('are not tested when the schema has none', () => {
        expect([...filesOf(TOYS, '/toys').values()].join('')).not.toContain('const ACCEPTED');
    });
});
