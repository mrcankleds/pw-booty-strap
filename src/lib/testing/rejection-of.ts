// A small helper that turns a rejected promise into its message.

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
    const outcome = await promise.then(
        () => undefined,
        (error: unknown) => ({ error }),
    );
    if (outcome === undefined) {
        throw new Error('Expected the promise to reject.');
    }
    return outcome.error instanceof Error ? outcome.error.message : String(outcome.error);
}
