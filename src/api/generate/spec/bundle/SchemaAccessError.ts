// The error for a schema that nobody was allowed to download.

/**
 * Thrown when a server refuses to give the schema, or the identity that should download it has no
 * usable token.
 *
 * @remarks
 * Callers must not recover from this by falling back to a snapshot: the user has to put the access
 * right, and until then the snapshot would go out of date unnoticed.
 *
 * @public
 */
export class SchemaAccessError extends Error {
    /** The error name, so that callers can tell a refusal from a failure. */
    public override readonly name = 'SchemaAccessError';
}
