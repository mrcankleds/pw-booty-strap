// Opens the request contexts that `apiAs` sends through.

import type { APIRequestContext, TestInfo } from '@playwright/test';
import { withTimeOfItsOwn } from './sign-in-time.ts';

/**
 * The request contexts of the other identities in one test.
 *
 * @remarks
 * Each identity gets its own, so that cookies set by one identity's responses are never sent on
 * another identity's requests. They are opened when the first request is sent, so that nobody signs
 * in for a test that does not need it.
 */
export class IdentityContexts {
    /** The contexts by identity, with and without a saved login. */
    readonly #opened = new Map<string, Promise<APIRequestContext>>();
    /** Opens a context, which the fixture disposes of. */
    readonly #open: (savedLogin?: string) => Promise<APIRequestContext>;
    /** Signs somebody in, or finds their saved login. */
    readonly #savedLogin: (name: string) => Promise<string | undefined>;
    /** The running test, which gets more time while somebody signs in. */
    readonly #testInfo: TestInfo;

    /**
     * Opens nothing yet.
     *
     * @param open - Opens a request context, signed in with a saved login when it gets one.
     * @param savedLogin - Signs somebody in, or finds their saved login.
     * @param testInfo - The running test.
     */
    public constructor(
        open: (savedLogin?: string) => Promise<APIRequestContext>,
        savedLogin: (name: string) => Promise<string | undefined>,
        testInfo: TestInfo,
    ) {
        this.#open = open;
        this.#savedLogin = savedLogin;
        this.#testInfo = testInfo;
    }

    /**
     * Finds the request context of an identity, opening it the first time.
     *
     * @param name - The identity's name.
     * @param usesLogin - Whether its requests need its saved login, because it has no token.
     * @returns The context.
     */
    public async of(name: string, usesLogin: boolean): Promise<APIRequestContext> {
        const key = `${String(usesLogin)} ${name}`;
        const opened =
            this.#opened.get(key) ??
            (usesLogin
                ? withTimeOfItsOwn(this.#testInfo, async () =>
                      this.#open(await this.#savedLogin(name)),
                  )
                : this.#open());
        this.#opened.set(key, opened);
        return opened;
    }
}
