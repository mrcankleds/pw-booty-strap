import { describe, expect, test } from 'bun:test';
import { securityGroupsOf, securitySchemesOf } from './security.ts';
import { SpecDocument } from '../SpecDocument.ts';

describe('securityGroupsOf', () => {
    test('keeps each requirement as a group: AND within, OR between', () => {
        expect(securityGroupsOf({ security: [{ A: [] }, { B: [], C: [] }] }, {})).toEqual([
            ['A'],
            ['B', 'C'],
        ]);
    });

    test('an empty requirement is an anonymous group', () => {
        expect(securityGroupsOf({ security: [{ A: [] }, {}] }, {})).toEqual([['A'], []]);
    });

    test('falls back to the root-level security', () => {
        expect(securityGroupsOf({}, { security: [{ Root: [] }] })).toEqual([['Root']]);
    });

    test('an empty operation-level list switches security off', () => {
        expect(securityGroupsOf({ security: [] }, { security: [{ Root: [] }] })).toEqual([]);
    });

    test('ignores malformed entries', () => {
        expect(securityGroupsOf({ security: [{ A: [] }, 'x', null] }, {})).toEqual([['A']]);
        expect(securityGroupsOf({}, {})).toEqual([]);
    });
});

describe('securitySchemesOf', () => {
    const components = (securitySchemes: Record<string, unknown>) => ({
        components: { securitySchemes },
    });

    test('describes api keys, http schemes and token schemes in OpenAPI 3', () => {
        expect(
            securitySchemesOf(
                new SpecDocument(
                    components({
                        Key: { type: 'apiKey', in: 'query', name: 'k' },
                        Bearer: { type: 'http', scheme: 'Bearer' },
                        Basic: { type: 'http', scheme: 'basic' },
                        OAuth: { type: 'oauth2' },
                        Oidc: { type: 'openIdConnect' },
                    }),
                    '3.0',
                ),
            ),
        ).toEqual({
            Key: { type: 'apiKey', in: 'query', name: 'k' },
            Bearer: { type: 'http', scheme: 'bearer' },
            Basic: { type: 'http', scheme: 'basic' },
            OAuth: { type: 'oauth2' },
            Oidc: { type: 'openIdConnect' },
        });
    });

    test('leaves out unsupported or malformed schemes', () => {
        expect(
            securitySchemesOf(
                new SpecDocument(
                    components({
                        Digest: { type: 'http', scheme: 'digest' },
                        NoName: { type: 'apiKey', in: 'header' },
                        BadPlace: { type: 'apiKey', in: 'body', name: 'x' },
                        Other: { type: 'mutualTLS' },
                        NotAnObject: 'x',
                    }),
                    '3.1',
                ),
            ),
        ).toEqual({});
    });

    test('reads securityDefinitions in Swagger 2 and maps basic to http basic', () => {
        expect(
            securitySchemesOf(
                new SpecDocument({ securityDefinitions: { Legacy: { type: 'basic' } } }, '2.0'),
            ),
        ).toEqual({ Legacy: { type: 'http', scheme: 'basic' } });
    });

    test('returns nothing when the document defines no schemes', () => {
        expect(securitySchemesOf(new SpecDocument({}, '3.0'))).toEqual({});
    });
});

describe('securitySchemesOf with untrusted names', () => {
    test('keeps a scheme called __proto__ as an entry', () => {
        const definitions: unknown = JSON.parse('{"__proto__":{"type":"oauth2"}}');
        const result = securitySchemesOf(
            new SpecDocument({ components: { securitySchemes: definitions } }, '3.0'),
        );
        expect(Object.getPrototypeOf(result)).toBe(Object.prototype);
        expect(Object.hasOwn(result, '__proto__')).toBe(true);
    });
});

describe('securitySchemesOf with apiKey names', () => {
    const key = (place: string, name: unknown) => ({
        components: { securitySchemes: { Key: { type: 'apiKey', in: place, name } } },
    });

    test('accepts HTTP token names for headers and cookies', () => {
        expect(
            securitySchemesOf(new SpecDocument(key('header', "X-Api_Key.1!#$%&'*+^`|~"), '3.0')),
        ).toEqual({
            Key: { type: 'apiKey', in: 'header', name: "X-Api_Key.1!#$%&'*+^`|~" },
        });
        expect(
            Object.keys(securitySchemesOf(new SpecDocument(key('cookie', 'session'), '3.0'))),
        ).toEqual(['Key']);
    });

    test.each([
        ['header', 'X Key'],
        ['header', 'X-Key\r\nInjected: 1'],
        ['header', 'X:Key'],
        ['cookie', 'a;b'],
        ['cookie', 'a=b'],
        ['cookie', 'a b'],
        ['header', 'caf\u00e9'],
        ['header', ''],
    ])('rejects %s name %j', (place, name) => {
        expect(() => securitySchemesOf(new SpecDocument(key(place, name), '3.0'))).toThrow('Key');
    });

    test('does not restrict query parameter names', () => {
        expect(
            Object.keys(securitySchemesOf(new SpecDocument(key('query', 'api key'), '3.0'))),
        ).toEqual(['Key']);
    });
});
