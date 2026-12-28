import { describe, expect, test } from 'bun:test';
import type { IApiTestKinds } from '../../../../define-config.ts';
import { answers, idIn, inputOf, json, NAMED, TOY, type TPaths } from '../testing/index.ts';
import { emitSpecs } from './index.ts';

describe('the kinds of tests', () => {
    const secured = { security: [{ token: [] }] };
    const paths: TPaths = {
        '/toys': {
            get: {
                operationId: 'listToys',
                parameters: [{ name: 'name', in: 'query', schema: { type: 'string' } }],
                responses: answers(200, { type: 'array', items: TOY }),
            },
            post: {
                ...secured,
                operationId: 'addToy',
                requestBody: json({
                    ...NAMED,
                    properties: { name: { type: 'string', minLength: 2, maxLength: 9 } },
                }),
                responses: answers(201, TOY),
            },
        },
        '/toys/{id}': {
            parameters: [idIn('id')],
            get: { ...secured, operationId: 'getToy', responses: answers(200, TOY) },
            delete: { ...secured, operationId: 'deleteToy', responses: answers(204) },
        },
    };

    /** What each kind writes that no other kind does. */
    const traces: Readonly<Record<keyof IApiTestKinds, string>> = {
        brokenValues: 'BROKEN_BY_POST',
        filters: 'filtered by name lists only matches',
        limits: 'ACCEPTED_BY_POST',
        noSignIn: 'without a sign-in is refused',
        permissions: 'DATA.allowed(',
        unknownId: 'with an unknown id is refused',
    };
    const allKinds = Object.keys(traces) as (keyof IApiTestKinds)[];

    /** Renders every test of the API, and lists the kinds that it has. */
    const kindsIn = (kinds?: IApiTestKinds) => {
        const input = inputOf(paths, '../../../identities.js', {}, kinds);
        const files = input.models.flatMap((model) => [...emitSpecs(input, model)]);
        const text = files.map(([, content]) => content).join('');
        return { text, files, found: allKinds.filter((kind) => text.includes(traces[kind])) };
    };

    test('are all written without a setting', () => {
        expect(kindsIn().found).toEqual(allKinds);
    });

    test.each(allKinds)('leave out only %s when that is turned off', (kind) => {
        const { found, text } = kindsIn({ [kind]: false });
        expect(found).toEqual(allKinds.filter((other) => other !== kind));
        expect(text).toContain('POST /toys creates a toy');
    });

    test('keep the tests that each method works, whatever is turned off', () => {
        const { found, files } = kindsIn(Object.fromEntries(allKinds.map((kind) => [kind, false])));
        expect(found).toEqual([]);
        expect(files.map(([name]) => name)).toEqual(['crud.spec.ts', 'no-changes.spec.ts']);
    });
});
