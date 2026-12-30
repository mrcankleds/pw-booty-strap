// The Playwright-backed `fetch` factory: applies an operation's credentials and retries a 401 once.

export { createAnonymousFetch } from './anonymous.ts';
export {
    createPlaywrightFetch,
    type IPlaywrightFetchOptions,
    type TPlaywrightFetch,
    type TRequestSource,
} from './fetch.ts';
