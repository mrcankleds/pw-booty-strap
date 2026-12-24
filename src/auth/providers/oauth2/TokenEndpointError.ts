// The sanitised error for a failed token request.

/**
 * The OAuth error codes that are safe to repeat: those of RFC 6749 and RFC 8707, and a few common
 * provider and OpenID Connect codes. A server can put anything in `error`, so nothing else is kept.
 */
const SAFE_CODES: ReadonlySet<string> = new Set([
    'invalid_request',
    'invalid_client',
    'invalid_grant',
    'invalid_scope',
    'invalid_target',
    'unauthorized_client',
    'unsupported_grant_type',
    'access_denied',
    'server_error',
    'temporarily_unavailable',
    'interaction_required',
    'login_required',
    'consent_required',
    'mfa_required',
]);

/**
 * A token request that the server rejected.
 *
 * @remarks
 * It carries only the HTTP status and the OAuth `error` code, and the code only when it is a
 * recognised one. The server's `error_description` is never kept, because a server can echo the
 * submitted secrets in it, so the error is safe to log. The provider's own logs hold the detail.
 *
 * In a test it is the `cause` of the error that `auth.token()` rejects with, which names the identity.
 *
 * @example
 * ```ts
 * const error: unknown = await auth.token().catch((reason: unknown) => reason);
 * const cause = error instanceof Error ? error.cause : undefined;
 * if (cause instanceof TokenEndpointError && cause.code === 'invalid_grant') {
 *     // The refresh token, password or assertion was refused.
 * }
 * ```
 */
export class TokenEndpointError extends Error {
    /** The HTTP status of the response. */
    public readonly status: number;
    /** The OAuth `error` code, when the response had a recognised one. */
    public readonly code: string | undefined;

    /**
     * Creates the error.
     *
     * @param status - The HTTP status.
     * @param code - The OAuth `error` field. An unrecognised value is discarded.
     */
    public constructor(status: number, code?: string) {
        const safe = code !== undefined && SAFE_CODES.has(code) ? code : undefined;
        super(
            `Token request failed with status ${status}${safe === undefined ? '' : ` (${safe})`}.`,
        );
        this.name = 'TokenEndpointError';
        this.status = status;
        this.code = safe;
    }
}
