import { describe, expect, test } from 'bun:test';
import { answers, filesOf, TOYS, type TPaths } from '../../testing/index.ts';

describe('permission tests', () => {
    /** Renders a file of an endpoint in a project with identities. */
    const withPeople = (paths: TPaths, path: string, file = 'permissions'): string =>
        filesOf(paths, path, '../../../identities.js').get(`${file}.spec.ts`) ?? '';

    test('are only for projects with identities', () => {
        expect([...filesOf(TOYS, '/toys').keys()]).not.toContain('permissions.spec.ts');
        expect(withPeople(TOYS, '/toys')).toContain("test.describe('/toys permission tests'");
    });

    test('ask for the people when they run, so that a new setting needs no new files', () => {
        const spec = withPeople(TOYS, '/toys');
        expect(spec).toContain("for (const person of DATA.allowed('/toys', 'post')) {");
        expect(spec).toContain("for (const person of DATA.refused('/toys', 'post')) {");
    });

    test('are never tagged as changing nothing, because somebody may have to sign in', () => {
        expect(withPeople(TOYS, '/toys')).not.toContain('TAGS.run.noChanges');
    });

    describe('of a list', () => {
        /** The toys, with a `GET` that lists them. */
        const withList = (response: unknown): TPaths => ({
            ...TOYS,
            '/toys': {
                ...TOYS['/toys'],
                get: { operationId: 'listToys', responses: answers(200, response) },
            },
        });
        const id = { id: { type: 'integer' }, name: { type: 'string' } };
        const items = { type: 'array', items: { type: 'object', properties: id } };

        test.each([
            ['a bare list', items],
            ['a list in a property', { type: 'object', properties: { data: items } }],
        ])('look for the record of somebody else in %s', (_what, response) => {
            const spec = withPeople(withList(response), '/toys');
            expect(spec).toContain("for (const person of DATA.limited('/toys')) {");
            expect(spec).toContain("DATA.skipUnlessListed('/toys', everything.body, id);");
        });

        test('do not when its items have no identifier', () => {
            const names = {
                type: 'array',
                items: { type: 'object', properties: { name: { type: 'string' } } },
            };
            const spec = withPeople(withList(names), '/toys');
            expect(spec).toContain("DATA.refused('/toys', 'list')");
            expect(spec).not.toContain('DATA.limited');
        });
    });

    test('do not delete an item that was there before', () => {
        const id = { name: 'id', in: 'path', required: true, schema: { type: 'integer' } };
        const operation = (operationId: string, status: number) => ({
            operationId,
            responses: { [status]: { description: 'done' } },
        });
        const paths = {
            '/members/{id}': {
                parameters: [id],
                get: operation('getMember', 200),
                delete: operation('removeMember', 204),
            },
        };
        const spec = withPeople(paths, '/members', 'crud');
        expect(spec).toContain("DATA.refused('/members', 'delete')");
        expect(spec).not.toContain("DATA.allowed('/members', 'delete')");
    });
});
