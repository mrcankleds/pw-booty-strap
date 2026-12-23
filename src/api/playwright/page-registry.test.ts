import { describe, expect, test } from 'bun:test';
import { withBaseUrls } from './page-registry.ts';
import type { IApiDefinition } from '../types/index.ts';

const USERS: IApiDefinition = {
    slug: 'users',
    baseUrl: 'http://original.example',
    sdk: {},
    operations: {},
    auth: {},
};
const REGISTRY = { users: USERS };

describe('withBaseUrls', () => {
    test('rejects an override that is not an absolute URL, naming the slug', () => {
        expect(() => withBaseUrls(REGISTRY, { users: 'not a url' })).toThrow('"users"');
        expect(() => withBaseUrls(REGISTRY, { users: '/api' })).toThrow('absolute URL');
    });

    test('accepts absolute URLs', () => {
        expect(() => withBaseUrls(REGISTRY, { users: 'http://localhost:3000' })).not.toThrow();
    });

    test('rejects an unknown slug, naming it and the known slugs', () => {
        // @ts-expect-error -- "usres" is a typo; only known slugs type-check
        expect(() => withBaseUrls(REGISTRY, { usres: 'http://localhost:3000' })).toThrow(
            /"usres".*"users"/u,
        );
    });

    test('rejects a non-HTTP(S) override', () => {
        expect(() => withBaseUrls(REGISTRY, { users: 'file:///tmp/example' })).toThrow(
            'http or https',
        );
    });
});
