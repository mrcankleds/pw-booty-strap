import { capitalised } from '../../../lib/values/index.ts';
import { beforeAll, describe, expect, test } from 'bun:test';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import {
    renderAuth,
    renderCleanUp,
    renderRegistry,
    renderWrapper,
    resolveSdkNames,
} from './emit.ts';
import { upperSnake } from './emit-text.ts';
import { loadSpec } from '../spec/load.ts';
import { normaliseSpec } from '../analyse/normalise/index.ts';
import { groupEndpoints } from '../analyse/endpoints.ts';
import { listOperations } from '../analyse/operations/index.ts';
import { groupResources } from '../analyse/resources.ts';
import { GENERATED_MARKER } from '../../../generate/index.ts';

const FIXTURES = fileURLToPath(new URL('../../../../tests/api/fixtures/', import.meta.url));

/** Squashes source so that formatting, comments and separators do not matter. */
function squash(source: string): string {
    return source
        .replace(/\/\*[\s\S]*?\*\//gu, '')
        .replace(/^\s*\/\/.*$/gmu, '')
        .replaceAll(/\s+/gu, '')
        .replaceAll(';', ',')
        .replaceAll(/,(?=[}\])>])/gu, '');
}

/** Lists the `name:{...}` entries of squashed source, ignoring their order. */
function entries(source: string): string[] {
    const squashed = squash(source).replaceAll(/response:[^,}]*(?=[,}])/gu, 'response:Z');
    return (squashed.match(/\w+:\{(?:[^{}']|'[^']*')*\}/gu) ?? []).sort();
}

/** Takes the text between two markers of the reference fixture. */
function between(text: string, start: string, end: string): string {
    const from = text.indexOf(start);
    const to = text.indexOf(end, from);
    return text.slice(from, to);
}

/** Renders everything for the users fixture, pretending hey-api exported the usual names. */
async function renderUsers(): Promise<{
    wrapper: string;
    operations: ReturnType<typeof listOperations>;
}> {
    const { document } = await loadSpec('users', 'users-spec.yaml', {
        cwd: FIXTURES,
        offline: true,
    });
    const normalised = normaliseSpec(document, '3.0', {
        requireBodies: true,
        requireResponseFields: false,
    });
    const operations = listOperations(normalised.document, '3.0');
    const exported = new Set(
        operations.flatMap((operation) => {
            const name = capitalised(operation.id);
            return [`T${name}Request`, `T${name}Response`, `z${name}Response`];
        }),
    );
    const wrapper = renderWrapper({
        slug: 'users',
        baseUrl: 'http://127.0.0.1:3000',
        operations,
        groups: groupResources(operations, {}, new Set()).groups,
        endpoints: groupEndpoints(normalised.document, '3.0', operations).endpoints,
        filter: 'auto',
        generatedExports: exported,
    });
    return { wrapper, operations };
}

describe('renderWrapper for the users fixture', () => {
    let section = '';
    let wrapper = '';

    beforeAll(async () => {
        const reference = await readFile(`${FIXTURES}users-wrapper.ts`, 'utf8');
        section = between(reference, '// --- 2.', '// --- 3.');
        ({ wrapper } = await renderUsers());
    });

    test('starts with the marker that makes it safe to regenerate', () => {
        expect(wrapper.startsWith(GENERATED_MARKER)).toBe(true);
    });

    test('emits the same operations interface as the reference', () => {
        const expected = between(
            section,
            'export interface IUsersOperations',
            '/** Request bodies',
        );
        const emitted = between(wrapper, 'export interface IUsersOperations', '/** Request bodies');
        expect(entries(emitted)).toEqual(entries(expected));
        expect(entries(emitted)).toHaveLength(4);
    });

    test('emits the same resource aliases as the reference', () => {
        const expected = between(section, '/** Request bodies', '/** Credentials');
        const emitted = between(wrapper, '/** Request bodies', '/** The endpoints of');
        expect(squash(emitted)).toBe(squash(expected));
    });

    test('emits the same API definition as the reference, apart from the zod schemas', () => {
        const expected = between(section, 'export const USERS_API', '\n    endpoints:');
        const emitted = between(wrapper, 'export const USERS_API', '\n    endpoints:');
        expect(entries(emitted)).toEqual(entries(expected));
        expect(entries(emitted)).toHaveLength(4);
        expect(squash(emitted).replaceAll(/response:[^,}]*(?=[,}])/gu, '')).toContain(
            "slug:'users',baseUrl:'http://127.0.0.1:3000',sdk:SDK,",
        );
    });

    test('emits the endpoints like the reference, and names their type in the definition', () => {
        const expected = between(section, 'const ENDPOINTS', '/** The users API:');
        const emitted = between(wrapper, 'const ENDPOINTS', '/** The users API:');
        expect(squash(emitted)).toBe(squash(expected));
        expect(wrapper).toContain(
            "export const USERS_API: IApiDefinition<'users', IUsersOperations, typeof ENDPOINTS, 'auto'>",
        );
        expect(squash(wrapper)).toContain("endpoints:ENDPOINTS,filter:'auto',");
    });

    test('imports the generated files and the credentials', () => {
        expect(wrapper).toContain("import { AUTH } from './auth.js';");
        expect(wrapper).toContain("import * as SDK from './generated/sdk.gen.js';");
        expect(wrapper).toContain("from 'pw-booty-strap/api'");
        expect(wrapper).not.toContain("from 'zod'");
    });
});

describe('renderWrapper edge cases', () => {
    const operation = {
        id: 'ping',
        method: 'GET',
        path: '/ping',
        security: [],
        hasBody: false,
    } as const;

    test('falls back to unknown and z.unknown() when hey-api exported no response, and has no auth', () => {
        const wrapper = renderWrapper({
            slug: 'billingV2',
            baseUrl: 'http://x.test',
            operations: [operation],
            groups: [],
            endpoints: [],
            filter: 'local',
            generatedExports: new Set(['TPingRequest']),
        });
        expect(wrapper).toContain("import * as z from 'zod';");
        expect(wrapper).toContain('response: unknown;');
        expect(wrapper).toContain('response: z.unknown()');
        expect(wrapper).toContain('auth: {},');
        expect(wrapper).toContain('export const BILLING_V2_API: IApiDefinition<');
        expect(wrapper).not.toContain('TCrudShapes');
        expect(wrapper).toContain("filter: 'local',");
    });

    test.each([
        [
            'its schema',
            {
                type: 'text/event-stream',
                isText: false,
                isOnly: true,
                schemaName: 'PingStreamItem',
            },
            'stream: { item: TPingStreamItem; isOnly: true }',
            "stream: { type: 'text/event-stream', isOnly: true, item: zPingStreamItem }",
        ],
        [
            'nothing about its items',
            { type: 'application/jsonl', isText: true, isOnly: false, schemaName: undefined },
            'stream: { item: unknown; isOnly: false }',
            "stream: { type: 'application/jsonl', isText: true, item: z.unknown() }",
        ],
    ])('describes a stream with %s', (_what, stream, type, meta) => {
        const wrapper = renderWrapper({
            slug: 'edge',
            baseUrl: 'http://x.test',
            operations: [{ ...operation, stream }],
            groups: [],
            endpoints: [],
            filter: 'auto',
            generatedExports: new Set(['TPingRequest', 'TPingStreamItem', 'zPingStreamItem']),
        });
        expect(wrapper).toContain(type);
        expect(wrapper).toContain(meta);
        expect(wrapper).toContain("import * as z from 'zod';");
    });

    test('emits includeErrorBody only when it is on', () => {
        const render = (includeErrorBody?: boolean): string =>
            renderWrapper({
                slug: 'edge',
                baseUrl: 'http://x.test',
                operations: [operation],
                groups: [],
                endpoints: [],
                filter: 'auto',
                ...(includeErrorBody === undefined ? {} : { includeErrorBody }),
                generatedExports: new Set(['TPingRequest']),
            });
        expect(render(true)).toContain('\n    includeErrorBody: true,\n');
        expect(render(false)).not.toContain('includeErrorBody');
        expect(render()).not.toContain('includeErrorBody');
    });
});

describe('resolveSdkNames and name collisions', () => {
    const info = (id: string, path: string, method: 'GET' | 'DELETE' = 'GET') =>
        ({ id, method, path, security: [], hasBody: false }) as const;

    test('maps reserved words to their underscored export and rejects mismatches', () => {
        const operations = [info('delete', '/a'), info('listUsers', '/b')];
        expect(resolveSdkNames(operations, new Set(['delete_', 'listUsers']))).toEqual(
            new Map([
                ['delete', 'delete_'],
                ['listUsers', 'listUsers'],
            ]),
        );
        expect(() => resolveSdkNames(operations, new Set(['listUsers', 'stray']))).toThrow(
            /no SDK function: delete.*no operation: stray/u,
        );
    });

    test('uses the numbered types of an operation whose names a component already has', () => {
        const operations = [{ ...info('save', '/a/{id}'), method: 'PUT', hasBody: true } as const];
        const wrapper = renderWrapper({
            slug: 'edge',
            baseUrl: 'http://x.test',
            operations,
            groups: groupResources(operations, {}, new Set()).groups,
            endpoints: [],
            filter: 'auto',
            generatedExports: new Set([
                'TSaveRequest',
                'TSaveRequest2',
                'TSaveResponse',
                'zSaveResponse',
                'zSaveResponse2',
            ]),
        });
        expect(wrapper).toContain(
            'save: { request: TSaveRequest2; response: TSaveResponse; security: never };',
        );
        expect(wrapper).toContain("replace: TSaveRequest2['body']");
        expect(wrapper).toContain('response: zSaveResponse2 }');
    });

    test('calls the renamed SDK function and imports a clashing type under another name', () => {
        const operations = [info('delete', '/a'), info('user', '/users/{id}')];
        const wrapper = renderWrapper({
            slug: 'edge',
            baseUrl: 'http://x.test',
            operations,
            groups: groupResources(operations, {}, new Set()).groups,
            endpoints: [],
            filter: 'auto',
            generatedExports: new Set(['TDeleteRequest', 'TUserRequest', 'TUserResponse']),
            sdkNames: new Map([
                ['delete', 'delete_'],
                ['user', 'user'],
            ]),
        });
        expect(wrapper).toContain('delete: SDK.delete_,');
        expect(wrapper).toContain('TUserResponse as TUserResponseOp');
        expect(wrapper).toContain('export type TUserResponse<');
    });
});

describe('renderAuth with hostile scheme names', () => {
    const transpiler = new Bun.Transpiler({ loader: 'ts' });

    test('quotes CR, U+2028, U+2029 and every control character as valid TypeScript', () => {
        const controls = Array.from({ length: 0x20 }, (_, code) => String.fromCodePoint(code));
        const names = [
            ...controls.map((character) => `a${character}b`),
            'a\u007fb',
            'a\u0085b',
            'a\u2028b',
            'a\u2029b',
            'a\rb',
        ];
        names.forEach((name, index) => {
            const auth = renderAuth('users', [`${name}${String(index)}`]);
            expect(() => transpiler.transformSync(auth)).not.toThrow();
            for (const raw of ['\r', '\u2028', '\u2029', '\u0000', '\u007f', '\u0085']) {
                expect(auth.includes(raw)).toBe(false);
            }
        });
    });

    test('writes the common escapes readably', () => {
        const auth = renderAuth('users', ["a'b\\c\r\u2028"]);
        expect(auth).toContain("'a\\'b\\\\c\\r\\u2028'");
    });

    test('rejects two schemes that map to the same environment variable', () => {
        expect(() => renderAuth('users', ['api-key', 'API_KEY'])).toThrow('USERS_API_KEY');
    });

    test('does not treat an inherited property as a scheme definition', () => {
        expect(() => renderAuth('users', ['constructor', 'toString'])).not.toThrow();
        expect(renderAuth('users', ['constructor'])).toContain('constructor: () =>');
    });
});

describe('renderAuth and renderRegistry', () => {
    test('auth.ts has one credential per scheme, is not marked as generated', () => {
        const auth = renderAuth('users', ['ApiKeyAuth', 'oauth2-main']);
        expect(auth).toContain("TApiAuth<'ApiKeyAuth' | 'oauth2-main'>");
        expect(auth).toContain("ApiKeyAuth: () => process.env['USERS_API_KEY_AUTH'] ?? ''");
        expect(auth).toContain("'oauth2-main': () => process.env['USERS_OAUTH2_MAIN'] ?? ''");
        expect(auth.startsWith(GENERATED_MARKER)).toBe(false);
    });

    test('bearer, OAuth2 and OIDC schemes ask the identity first; the rest stay env-only', () => {
        const auth = renderAuth('users', ['B', 'O', 'I', 'K', 'N'], {
            B: { type: 'http', scheme: 'bearer' },
            O: { type: 'oauth2' },
            I: { type: 'openIdConnect' },
            K: { type: 'apiKey', in: 'header', name: 'X-Key' },
        });
        for (const [name, variable] of [
            ['B', 'USERS_B'],
            ['O', 'USERS_O'],
            ['I', 'USERS_I'],
        ] as const) {
            expect(auth).toContain(
                `${name}: async ({ identity }) =>\n        (await tokenFor(identity, 'users')) ?? process.env['${variable}'] ?? '',`,
            );
        }
        expect(auth).toContain("K: () => process.env['USERS_K'] ?? ''");
        expect(auth).toContain("N: () => process.env['USERS_N'] ?? ''");
        expect(renderAuth('users', ['X'], { X: { type: 'http', scheme: 'basic' } })).toContain(
            "X: () => process.env['USERS_X'] ?? ''",
        );
    });

    test('the registry passes identities to createApiTest only when given a path', () => {
        const registry = renderRegistry(['users'], '../auth/identities.js');
        expect(registry).toContain("import { IDENTITIES } from '../auth/identities.js';");
        expect(registry).toContain('createApiTest(REGISTRY, { identities: IDENTITIES });');
    });

    test('the registry turns clean-up on, and says who deletes', () => {
        expect(renderRegistry(['users'], undefined, true)).toContain(
            'createApiTest(REGISTRY, { cleanUp: true });',
        );
        expect(renderRegistry(['users'], '../ids.js', { identity: 'admin' })).toContain(
            "createApiTest(REGISTRY, { identities: IDENTITIES, cleanUp: { identity: 'admin' } });",
        );
        expect(renderCleanUp()).toStartWith(GENERATED_MARKER);
    });

    test('the registry augments IApiRegistry and re-exports test and expect', async () => {
        const reference = await readFile(`${FIXTURES}users-wrapper.ts`, 'utf8');
        const registry = renderRegistry(['users', 'billingV2']);
        expect(registry.startsWith(GENERATED_MARKER)).toBe(true);
        expect(registry).toContain("import { USERS_API } from './users/index.js';");
        expect(registry).toContain('users: typeof USERS_API;');
        expect(registry).toContain('billingV2: typeof BILLING_V2_API;');
        expect(registry).toContain('export const { test, expect } = createApiTest(REGISTRY);');
        expect(squash(between(reference, 'declare module', '\n}\n'))).toContain(
            'interfaceIApiRegistry{users:typeofUSERS_API}',
        );
        expect(upperSnake('billingV2')).toBe('BILLING_V2');
    });
});
