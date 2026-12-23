import type { Browser } from '@playwright/test';

/** Changes to a {@link fakeBrowser}. */
interface IFakeBrowserOptions {
    /** Receives what happens to the browser, in order. */
    readonly events?: string[];
    /** Members of the browser context that differ. */
    readonly context?: object;
}

/**
 * Stands in for the browser that logins use, which would otherwise have to start.
 *
 * @param options - What to record and what to change.
 * @returns What `storageStateFor` opens the browser with.
 */
export function fakeBrowser(options: IFakeBrowserOptions = {}): () => Promise<Browser> {
    const { events = [], context } = options;
    const connection = { _instrumentation: {} };
    const double = {
        _connection: connection,
        request: {},
        tracing: { stop: async () => Promise.resolve() },
        newPage: async () => {
            events.push('page');
            return Promise.resolve({});
        },
        storageState: async ({ indexedDB }: { readonly indexedDB: boolean }) => {
            events.push(`save indexedDB=${String(indexedDB)}`);
            return Promise.resolve({ cookies: [], origins: [] });
        },
        close: async () => {
            events.push('close');
            return Promise.resolve();
        },
        setDefaultTimeout: () => undefined,
        setDefaultNavigationTimeout: () => undefined,
        ...context,
    };
    const browser = {
        newContext: async ({ baseURL }: { readonly baseURL?: string }) => {
            events.push(`context baseURL=${baseURL ?? 'none'}`);
            return Promise.resolve(double);
        },
    };
    // The one cast: a double of the few members of Playwright that a login touches.
    return async () => {
        events.push('open');
        return Promise.resolve(browser as unknown as Browser);
    };
}
