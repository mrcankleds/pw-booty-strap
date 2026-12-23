// Compile-time tests for credential reads on identity handles (type-checked by `tsc`).

import { describe, expect, test } from 'bun:test';
import type { IIdentity, ITokenProvider, THandleOf, TIdentityMap } from './types.ts';

/** Identities with and without a default credential. */
interface IIdentitiesUnderTest extends TIdentityMap {
    readonly robot: { readonly credentials: { readonly legacy: ITokenProvider } };
    readonly admin: { readonly token: ITokenProvider };
    readonly mixed: {
        readonly token: ITokenProvider;
        readonly credentials: { readonly api: ITokenProvider };
    };
    readonly dynamic: IIdentity;
}

/** Never called: the body exists so that `tsc` checks each call expression. */
function checkHandles(
    robot: THandleOf<IIdentitiesUnderTest, 'robot'>,
    admin: THandleOf<IIdentitiesUnderTest, 'admin'>,
    mixed: THandleOf<IIdentitiesUnderTest, 'mixed'>,
    dynamic: THandleOf<IIdentitiesUnderTest, 'dynamic'>,
): void {
    void robot.token('legacy');
    void robot.header('legacy', { rejected: 'Bearer x' });
    void robot.hasToken();
    // @ts-expect-error robot declares no default credential, so the name is required.
    void robot.token();
    // @ts-expect-error robot declares no default credential, so the name is required.
    void robot.header();
    // @ts-expect-error an explicit undefined does not select a credential that does not exist.
    void robot.token(undefined);
    // @ts-expect-error an explicit undefined does not select a credential that does not exist.
    void robot.header(undefined, { rejected: 'x' });
    // @ts-expect-error only declared credential names are accepted.
    void robot.token('other');

    void admin.token();
    void admin.header(undefined, { rejected: 'Bearer x' });
    void mixed.token();
    void mixed.token('api');

    // A widened identity keeps permissive typing; the manager validates names at runtime.
    void dynamic.token();
    void dynamic.header('anything');
}

describe('identity handle credential typing', () => {
    test('is verified at compile time', () => {
        expect(typeof checkHandles).toBe('function');
    });
});
