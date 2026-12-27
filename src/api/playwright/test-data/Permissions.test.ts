import { afterEach, describe, expect, test } from 'bun:test';
import { defineIdentities } from '../../../auth/define.ts';
import { staticToken } from '../../../auth/providers/simple/static-token.ts';
import { keepRunningSettings } from '../../../lib/running-settings.ts';
import { Permissions } from './Permissions.ts';

const IDENTITIES = defineIdentities(
    {
        admin: { token: staticToken('a') },
        shopper: { token: staticToken('s') },
        courier: { credentials: { delivery: staticToken('c') } },
        guest: {},
    },
    { defaultApiIdentity: 'admin' },
);

afterEach(() => {
    keepRunningSettings({});
});

/** Reads the permissions of the shop API for `/orders`. */
const permissionsOf = (permissions: unknown, path = '/orders'): Permissions<string> =>
    new Permissions<string>('shop', { [path]: { permissions } }, IDENTITIES);

const titles = (people: readonly { readonly title: string }[]): string[] =>
    people.map(({ title }) => title);

describe('who may do something', () => {
    test('leaves out the default API identity, which the CRUD tests run as', () => {
        const permissions = permissionsOf({ delete: ['admin', 'shopper'] });
        expect(titles(permissions.allowed('/orders', 'delete'))).toEqual(['shopper']);
    });

    test('is tried with their own record and with somebody else’s when it ends in :own', () => {
        const permissions = permissionsOf({ get: ['admin', 'shopper:own'] });
        const [allowed] = permissions.allowed('/orders', 'get');
        expect(allowed).toMatchObject({ title: 'shopper (their own)', isOwner: true });
        expect(titles(permissions.refused('/orders', 'get'))).toEqual([
            'courier',
            'guest',
            "shopper (somebody else's)",
        ]);
    });

    test('counts in full when a name is there with and without :own', () => {
        const permissions = permissionsOf({ get: ['shopper', 'shopper:own'] });
        expect(titles(permissions.allowed('/orders', 'get'))).toEqual(['shopper']);
        expect(titles(permissions.refused('/orders', 'get'))).not.toContain(
            "shopper (somebody else's)",
        );
    });

    test('is allowed a list of their own records, and is not refused it', () => {
        const permissions = permissionsOf({ list: ['admin', 'shopper:own'] });
        expect(titles(permissions.allowed('/orders', 'list'))).toEqual(['shopper']);
        expect(titles(permissions.limited('/orders'))).toEqual(['shopper']);
        expect(titles(permissions.refused('/orders', 'list'))).toEqual(['courier', 'guest']);
    });
});

describe('who may not', () => {
    test('is nobody for an action without a setting', () => {
        const permissions = permissionsOf({ delete: ['admin'] });
        expect(permissions.refused('/orders', 'get')).toEqual([]);
        expect(permissions.refused('/other', 'delete')).toEqual([]);
    });

    test('is everybody when the list is empty, also the default API identity', () => {
        const refused = permissionsOf({ delete: [] }).refused('/orders', 'delete');
        expect(titles(refused)).toEqual(['admin', 'shopper', 'courier', 'guest']);
    });

    test('sends no credentials when they cannot sign in to this API', () => {
        const refused = permissionsOf({ delete: ['admin'] }).refused('/orders', 'delete');
        expect(refused.map(({ name, options }) => [name, options])).toEqual([
            ['shopper', {}],
            ['courier', { anonymous: true }],
            ['guest', { anonymous: true }],
        ]);
    });

    test('may only get a 401 when nothing says that the API knows them', () => {
        const known = permissionsOf({ post: ['shopper'], delete: ['admin'] });
        const statuses = Object.fromEntries(
            known.refused('/orders', 'delete').map(({ name, refusals }) => [name, refusals]),
        );
        expect(statuses).toEqual({
            shopper: [403, 404],
            courier: [401, 403, 404],
            guest: [401, 403, 404],
        });
        const [shopper] = known.refused('/orders', 'delete');
        expect(shopper?.hint).toContain('their sign-in did not work');
    });

    test('is refused with the statuses of the config, first those of the API itself', () => {
        keepRunningSettings({
            apiOptions: { refusals: { noSignIn: [400], unknownId: [410] } },
            api: { shop: { refusals: { noSignIn: [403, 407] } } },
        });
        const permissions = permissionsOf({ post: ['shopper'], delete: ['admin'] });
        const refused = permissions.refused('/orders', 'delete');
        expect(refused.map(({ name, refusals }) => [name, refusals])).toEqual([
            ['shopper', [403, 410]],
            ['courier', [403, 407, 410]],
            ['guest', [403, 407, 410]],
        ]);
    });

    test('is not told 404 for a list or a POST, whose path always exists', () => {
        const refused = permissionsOf({ list: ['admin'] }).refused('/orders', 'list');
        expect(refused.flatMap(({ refusals }) => refusals)).not.toContain(404);
        const inside = permissionsOf({ list: ['admin'] }, '/users/{id}/orders');
        expect(inside.refused('/users/{id}/orders', 'list')[0]?.refusals).toContain(404);
    });
});

test('somebody can have a record of their own unless `post` leaves them out', () => {
    expect(permissionsOf({}).mayCreate('/orders', 'shopper')).toBe(true);
    expect(permissionsOf({ post: ['shopper'] }).mayCreate('/orders', 'shopper')).toBe(true);
    expect(permissionsOf({ post: ['admin'] }).mayCreate('/orders', 'shopper')).toBe(false);
});

test('a project without identities has nobody to test', () => {
    const permissions = new Permissions(
        'shop',
        { '/orders': { permissions: { get: ['x'] } } },
        undefined,
    );
    expect(permissions.allowed('/orders', 'get')).toEqual([]);
    expect(permissions.refused('/orders', 'get')).toEqual([]);
});
