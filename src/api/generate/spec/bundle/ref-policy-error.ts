// The error for a `$ref` or redirect that breaks the schema loading policy.

/**
 * Thrown when a `$ref` or redirect breaks the loading policy.
 *
 * @remarks
 * Callers must not recover from this by falling back to a snapshot: a violation is a refusal,
 * not a transient failure.
 *
 * @public
 */
export class RefPolicyError extends Error {
    /** The error name, so that callers can tell a refusal from a failure. */
    public override readonly name = 'RefPolicyError';
}
