import { describe, expect, test } from 'bun:test';
import { identitySides } from './identity-sides.ts';

const DEFAULTS = { defaultApiIdentity: 'admin', defaultUiIdentity: 'shopper' };

describe('identitySides', () => {
    test('a side that is left out uses its own default', () => {
        expect(identitySides({}, DEFAULTS)).toEqual({ api: 'admin', ui: 'shopper' });
        expect(identitySides({ ui: 'viewer' }, DEFAULTS)).toEqual({ api: 'admin', ui: 'viewer' });
        expect(identitySides({ api: 'viewer' }, DEFAULTS)).toEqual({
            api: 'viewer',
            ui: 'shopper',
        });
    });

    test('one side never borrows from the other', () => {
        expect(identitySides({ ui: 'viewer' }, {})).toEqual({ api: undefined, ui: 'viewer' });
        expect(identitySides({ api: 'admin' }, {})).toEqual({ api: 'admin', ui: undefined });
    });

    test('a bare name is refused, with the right form', () => {
        // Playwright does not check types, so this reaches the fixture.
        const read = (choice: unknown): unknown =>
            Reflect.apply(identitySides, undefined, [choice, DEFAULTS]);
        expect(() => read('admin')).toThrow('Use `{ api: "admin" }`, `{ ui: "admin" }` or both.');
    });
});
