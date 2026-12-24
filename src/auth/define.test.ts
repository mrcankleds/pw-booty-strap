import { afterEach, describe, expect, test } from 'bun:test';
import { defineIdentities, env, IDENTITY_DEFAULTS } from './define.ts';
import type { IToken, ITokenProvider, TIdentityMap } from './types.ts';

/** A provider that hands out a fixed token. */
const PROVIDER: ITokenProvider = {
    kind: 'test',
    fingerprint: [],
    persist: false,
    acquire: async (): Promise<IToken> =>
        Promise.resolve({ accessToken: 't', tokenType: 'Bearer' }),
};

describe('defineIdentities', () => {
    test('keeps the identities and fills in the defaults', () => {
        const identities = { admin: { token: PROVIDER } };
        const defined = defineIdentities(identities);
        expect(defined.identities).toBe(identities);
        expect(defined.options).toEqual({
            directory: IDENTITY_DEFAULTS.directory,
            // Written out, so that a changed default fails here.
            refreshBefore: 60_000,
        });
    });

    test('defaults to a folder of its own inside playwright/.auth', () => {
        expect(defineIdentities({}).options.directory).toBe('playwright/.auth/pw-booty-strap');
    });

    test('keeps every given option', () => {
        const fetch = globalThis.fetch;
        const defined = defineIdentities(
            { admin: { token: PROVIDER }, viewer: {} },
            {
                directory: 'tmp auth',
                refreshBefore: 0,
                defaultApiIdentity: 'admin',
                defaultUiIdentity: 'viewer',
                fetch,
            },
        );
        expect(defined.options).toEqual({
            directory: 'tmp auth',
            refreshBefore: 0,
            defaultApiIdentity: 'admin',
            defaultUiIdentity: 'viewer',
            fetch,
        });
    });

    test('keeps renewTimeout', () => {
        expect(defineIdentities({ admin: {} }, { renewTimeout: 5000 }).options.renewTimeout).toBe(
            5000,
        );
    });

    test.each([0, -1, Number.NaN, Number.POSITIVE_INFINITY])('rejects renewTimeout %p', (value) => {
        expect(() => defineIdentities({ admin: {} }, { renewTimeout: value })).toThrow(
            '`renewTimeout` must be a finite number of milliseconds above zero.',
        );
    });

    test.each(['../admin', 'a.b', 'a/b', ''])('rejects the identity name %p', (name) => {
        expect(() => defineIdentities({ [name]: {} })).toThrow(/may only contain/);
    });

    test('rejects an unsafe credential name', () => {
        expect(() => defineIdentities({ admin: { credentials: { 'x/y': PROVIDER } } })).toThrow(
            'The credential name "x/y" may only contain letters, digits, "_" and "-".',
        );
    });

    test('rejects token together with credentials.default', () => {
        expect(() =>
            defineIdentities({ admin: { token: PROVIDER, credentials: { default: PROVIDER } } }),
        ).toThrow('The identity "admin" sets both `token` and `credentials.default`; set one.');
    });

    test.each(['defaultApiIdentity', 'defaultUiIdentity'])('rejects an undeclared %s', (option) => {
        const identities: TIdentityMap = { admin: {} };
        expect(() => defineIdentities(identities, { [option]: 'root' })).toThrow(
            `The identity "root" of \`${option}\` is not declared.`,
        );
    });

    test.each([-1, Number.NaN, Number.POSITIVE_INFINITY])('rejects refreshBefore %p', (value) => {
        expect(() => defineIdentities({}, { refreshBefore: value })).toThrow(/refreshBefore/);
    });
});

describe('env', () => {
    const variableName = 'PW_BOOTY_STRAP_TEST_SECRET';
    afterEach(() => {
        Reflect.deleteProperty(process.env, variableName);
    });

    test('reads the variable when called, not when created', () => {
        const secret = env(variableName);
        process.env[variableName] = 's3cret';
        expect(secret()).toBe('s3cret');
    });

    test.each([undefined, ''])('names a missing variable without a value (%p)', (value) => {
        if (value !== undefined) {
            process.env[variableName] = value;
        }
        expect(env(variableName)).toThrow(`Missing environment variable ${variableName}`);
    });
});
