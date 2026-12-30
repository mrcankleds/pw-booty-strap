// Errors for requests that got no response. Playwright's own errors quote the URL and every header
// sent, including those that a request context adds, whose values this package never sees and so
// cannot redact. Nothing from the original error is therefore copied: it only selects a fixed
// description from the list below.

/**
 * The known reasons, each with what the first line of Playwright's error looks like for it. The
 * first match wins, so specific codes come before general wording.
 */
const REASONS: readonly (readonly [RegExp, string])[] = [
    [/ECONNREFUSED/u, 'ECONNREFUSED, the connection was refused'],
    [/ECONNRESET/u, 'ECONNRESET, the connection was closed'],
    [/ENOTFOUND/u, 'ENOTFOUND, the host name was not found'],
    [/EAI_AGAIN/u, 'EAI_AGAIN, the host name lookup failed'],
    [/EHOSTUNREACH/u, 'EHOSTUNREACH, the host cannot be reached'],
    [/ENETUNREACH/u, 'ENETUNREACH, the network cannot be reached'],
    [/EADDRNOTAVAIL/u, 'EADDRNOTAVAIL, this computer has no free port left for now'],
    [/ETIMEDOUT/u, 'ETIMEDOUT, the connection timed out'],
    [
        /EPIPE|socket hang up|socket disconnected|other side closed|terminated/u,
        'the connection was closed',
    ],
    [/timed out|Timeout \d+ms exceeded/u, 'the request timed out'],
    [/certificate/iu, 'the TLS certificate was not accepted'],
    [/EPROTO|SSL routines|wrong version number/u, 'the TLS handshake failed'],
    [/Parse Error/u, 'the response was not valid HTTP'],
    [/failed to decompress/u, 'the response body could not be decompressed'],
    [/Invalid character in header|invalid header value/iu, 'a header has an invalid value'],
    [/Protocol .* not supported/u, 'the URL is not http or https'],
    [/disposed|has been closed/u, 'the request context was closed'],
];

/** The reason given for an error that {@link REASONS} does not list. */
const UNKNOWN_REASON =
    "an unrecognised error. Run with DEBUG=pw:api for Playwright's log, which can contain secrets";

/**
 * Creates the error for a request that failed, without any of the original error's text.
 *
 * @remarks
 * The original is deliberately not the `cause`, because reporters and `console.error` print
 * causes.
 *
 * @param error - What Playwright or the response conversion rejected with.
 * @param request - A description of the request that holds no secrets: the method, the path
 *   template and the configured origin.
 * @returns The error to throw.
 *
 * @internal
 */
export function transportError(error: unknown, request: string): Error {
    const text = error instanceof Error ? error.message : '';
    // Only the first line: the call log below it holds the URL and headers.
    const line = text.split('\n', 1)[0] ?? '';
    const reason = REASONS.find(([pattern]) => pattern.test(line))?.[1] ?? UNKNOWN_REASON;
    return new Error(`${request} failed: ${reason}.`);
}
