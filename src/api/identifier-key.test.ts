import { describe, expect, test } from 'bun:test';
import { ownIdentifierKeys, wrapperIn } from './identifier-key.ts';

describe('ownIdentifierKeys', () => {
    test.each([
        '/users/{id}',
        '/users/{userId}',
        '/users/{user_id}',
        '/users/{userUuid}',
        '/categories/{categoryId}',
        '/addresses/{addressId}',
        '/shelves/{shelfId}',
        '/people/{personId}',
        '/children/{childId}',
        '/user-profiles/{profileId}',
        '/accounts/{userAccountId}',
        '/repos/{owner}/{repoId}',
        '/store/order/{orderId}',
    ])('takes a plain id for %s', (path) => {
        expect(ownIdentifierKeys(['name', 'id'], path, () => false)).toEqual(['id']);
    });

    test.each([
        '/groups/{groupId}/members/{userId}',
        '/staff/{employeeId}',
        '/{tenantId}',
        '/x/{code}',
    ])('takes no plain id for %s', (path) => {
        expect(ownIdentifierKeys(['name', 'id'], path, () => false)).toEqual([]);
    });

    test('prefers the name of the parameter', () => {
        const path = '/users/{userId}';
        expect(ownIdentifierKeys(['id', 'user_id'], path, () => false)).toEqual(['user_id', 'id']);
    });

    test('takes no plain id from a body that holds the item in a property', () => {
        const path = '/groups/{groupId}/users/{userId}';
        expect(ownIdentifierKeys(['id', 'user'], path, (name) => name === 'user')).toEqual([]);
        expect(ownIdentifierKeys(['id', 'user'], path, () => false)).toEqual(['id']);
    });
});

describe('wrapperIn', () => {
    test('finds a wrapper beside nothing but the parts of an envelope', () => {
        expect(wrapperIn(['data'], () => true)).toBe('data');
        expect(wrapperIn(['status', 'request_id', 'result'], () => true)).toBe('result');
    });

    test('finds none when the body has something of its own', () => {
        expect(wrapperIn(['id', 'item'], () => true)).toBeUndefined();
        expect(wrapperIn(['quantity', 'item'], () => true)).toBeUndefined();
        expect(wrapperIn(['data'], () => false)).toBeUndefined();
        expect(wrapperIn(['status', 'code'], () => true)).toBeUndefined();
    });
});
