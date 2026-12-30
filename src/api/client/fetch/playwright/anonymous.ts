// Sends requests as nobody, for tests of what an API refuses.

import { discard, newCleanContext } from '../transport/fetch-response.ts';
import {
    createPlaywrightFetch,
    type IPlaywrightFetchOptions,
    type TPlaywrightFetch,
} from './fetch.ts';

/**
 * Creates a `fetch` that sends each request without credentials, through a temporary request context,
 * since the test's own can hold cookies, headers and HTTP credentials.
 *
 * @param options - The API's options.
 * @returns The `fetch`.
 *
 * @internal
 */
export function createAnonymousFetch(options: IPlaywrightFetchOptions): TPlaywrightFetch {
    const operations = Object.fromEntries(
        Object.entries(options.operations).map(([id, operation]) => [
            id,
            { ...operation, security: [] },
        ]),
    );
    return async (input, init, id) => {
        const context = await newCleanContext();
        try {
            return await createPlaywrightFetch(context, { ...options, operations })(
                input,
                init,
                id,
            );
        } finally {
            await discard(context);
        }
    };
}
