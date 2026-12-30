// Lets something else follow the requests of a client: what is sent, and how it ended.

/**
 * What a server answered, as far as it can tell what was created.
 *
 * @internal
 */
export interface IAnswer {
    /** The HTTP status. */
    readonly status: number;
    /** The `Location` header. */
    readonly location?: string | null | undefined;
    /** The body's text, when it could be read. */
    readonly body?: string | undefined;
}

/**
 * Is told how a request ended: with an answer, with nothing although it may have arrived, or with
 * `'not sent'`.
 *
 * @internal
 */
export type TFinishCall = (outcome: IAnswer | 'not sent' | undefined) => void;

/**
 * Is told about each request just before it is sent, once its credentials are known.
 *
 * @internal
 */
export type TCallObserver = (method: string, url: URL) => TFinishCall | undefined;

/**
 * Whether an error says that a request never reached a server.
 *
 * @param error - The error, from Playwright or from this package's `fetch`.
 * @returns `true` when there was no connection. Any other failure may have come too late.
 *
 * @internal
 */
export function neverArrived(error: unknown): boolean {
    return (
        error instanceof Error &&
        /ECONNREFUSED|ENOTFOUND|EADDRNOTAVAIL|EAI_AGAIN|EHOSTUNREACH|ENETUNREACH/u.test(
            error.message,
        )
    );
}

/**
 * Reads what an observer is told about a response.
 *
 * @param response - The response, whose body can still be read afterwards.
 * @param isStream - Whether the body may never end, and is therefore left out.
 * @returns The answer.
 */
async function answerOf(response: Response, isStream: boolean): Promise<IAnswer> {
    return {
        status: response.status,
        location: response.headers.get('location'),
        body: isStream
            ? undefined
            : await response
                  .clone()
                  .text()
                  .catch(() => undefined),
    };
}

/**
 * Sends a request and tells an observer how it ended.
 *
 * @remarks
 * After a `POST` that redirects to a page, only the redirect tells what the `POST` did. The page
 * may show records that were there before, so an observer is never told about it. A request that is
 * sent again, after a `401` or by a redirect, ends as its last sending did.
 *
 * @param finish - Is told how the request ended, when it is observed.
 * @param send - Sends the request, and passes on each answer to the request itself, rather than to
 *   a `GET` that a redirect led to. It passes on `undefined` each time it is about to send it.
 * @param isStream - Whether the answer is a stream, of which only the status and headers are told.
 * @returns The final response, whose body can still be read.
 * @throws Whatever `send` throws.
 *
 * @internal
 */
export async function observed(
    finish: TFinishCall | undefined,
    send: (onAnswer: (response: Response | undefined) => void) => Promise<Response>,
    isStream = false,
): Promise<Response> {
    const last: { answer?: Response | undefined } = {};
    try {
        return await send((response) => {
            last.answer = response;
        });
    } catch (error: unknown) {
        if (last.answer === undefined) {
            finish?.(neverArrived(error) ? 'not sent' : undefined);
        }
        throw error;
    } finally {
        if (last.answer !== undefined) {
            finish?.(await answerOf(last.answer, isStream));
        }
    }
}
