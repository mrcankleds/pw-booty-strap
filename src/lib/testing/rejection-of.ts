// Small helpers that wait for a promise to reject, and fail the test when it does not.

import { messageOf } from '../values/index.ts';

/**
 * Waits for a promise that must reject and returns what it rejected with.
 *
 * @param promise - A promise expected to reject. It may be missing, as from an optional call.
 * @returns The error, which need not be an `Error`.
 * @throws Error when there is no promise, or when it resolves.
 *
 * @internal
 */
export async function errorOf(promise: Promise<unknown> | undefined): Promise<unknown> {
    const outcome = await promise?.then(
        () => undefined,
        (error: unknown) => ({ error }),
    );
    if (outcome === undefined) {
        throw new Error('Expected the promise to reject.');
    }
    return outcome.error;
}

/**
 * Waits for a promise that must reject and returns the error message.
 *
 * @remarks
 * Used by the tests so that rejections can be asserted without `.rejects`, which the lint rules
 * treat as a non-thenable.
 *
 * @param promise - A promise expected to reject.
 * @returns The message of the error it rejected with.
 * @throws Error when the promise resolves.
 *
 * @internal
 */
export async function rejectionOf(promise: Promise<unknown>): Promise<string> {
    const error = await errorOf(promise);
    return messageOf(error);
}
