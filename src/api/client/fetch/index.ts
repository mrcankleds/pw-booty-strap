// The Playwright-backed `fetch`: credential handling, redirects and response conversion. Only the
// factory, its option types and the context helpers that the client shares leave this folder.

export {
    createPlaywrightFetch,
    type IPlaywrightFetchOptions,
    type TPlaywrightFetch,
    type TRequestSource,
} from './playwright/index.ts';
export { networkError, transportError } from './transport/index.ts';
export { discard, newCleanContext } from './transport/fetch-response.ts';
export {
    neverArrived,
    type IAnswer,
    type TCallObserver,
    type TFinishCall,
} from './call-observer.ts';
