// Says why a download got no answer. Node's `fetch` only says "fetch failed".

/** Codes that mean that Node has nothing to check the server's certificate against. */
const UNKNOWN_CERTIFICATE = /SELF_SIGNED|UNABLE_TO_(?:GET|VERIFY)/u;

/**
 * Adds the network's error code, and what to do about it, to an error of `fetch`.
 *
 * @remarks
 * Only the code is used, because the text behind it can quote the URL.
 *
 * @param error - What `fetch` rejected with. Node puts the code on its cause.
 * @returns The error to throw: the same one when it has no such code, as when the load is cancelled.
 *
 * @internal
 */
export function explainNetworkError(error: unknown): unknown {
    const cause = error instanceof Error ? error.cause : undefined;
    const code = cause instanceof Error && 'code' in cause ? cause.code : undefined;
    if (typeof code !== 'string') {
        return error;
    }
    const advice = UNKNOWN_CERTIFICATE.test(code)
        ? "because Node does not trust the server's certificate. For a development certificate, set NODE_EXTRA_CA_CERTS to its PEM file"
        : 'so check that the server is running and that the URL is right';
    return new Error(`fetch failed: ${code}, ${advice}`, { cause: error });
}
