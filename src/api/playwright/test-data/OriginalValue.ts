// The value of an endpoint that holds one thing, such as `/settings`, so that tests can put it back.

import { isDeepStrictEqual } from 'node:util';
import type { ITestDataFixtures } from '../../types/index.ts';
import { pick } from '../pick.ts';

/**
 * How an {@link OriginalValue} is read and put back.
 *
 * @public
 */
export interface IOriginalValueCalls {
    /** Reads the whole value. */
    readonly read: (fixtures: ITestDataFixtures) => Promise<unknown>;
    /** Writes the fields that tests change, and fails when the API refuses them. */
    readonly write: (fixtures: ITestDataFixtures, body: Record<string, unknown>) => Promise<void>;
}

/**
 * What an endpoint held before the tests of a file changed it.
 *
 * @remarks
 * Nothing is written when the value could not be read first, or when no test changed it.
 *
 * @example
 * ```ts
 * const original = DATA.original(['theme'], {
 *     read: async ({ api }) => api.shop.endpoint('/settings').get(),
 *     write: async ({ api }, body) => {
 *         await api.shop.endpoint('/settings').put(body);
 *     },
 * });
 * test.beforeAll(async ({ api }) => original.read({ api }));
 * test.afterAll(async ({ api }) => original.putBack({ api }));
 * ```
 *
 * @public
 */
export class OriginalValue {
    /** The fields that tests change. */
    readonly #fields: readonly string[];
    /** Reads and writes the value. */
    readonly #calls: IOriginalValueCalls;
    /** Those fields as they were, once read. */
    #before: Record<string, unknown> = {};

    /**
     * Describes the value.
     *
     * @param fields - The fields that tests change.
     * @param calls - How it is read and written.
     */
    public constructor(fields: readonly string[], calls: IOriginalValueCalls) {
        this.#fields = fields;
        this.#calls = calls;
    }

    /**
     * Reads the value. Call it in a `beforeAll` hook.
     *
     * @param fixtures - The fixtures of the hook.
     */
    public async read(fixtures: ITestDataFixtures): Promise<void> {
        this.#before = pick(await this.#calls.read(fixtures), ...this.#fields);
    }

    /**
     * Puts the value back if a test changed it. Call it in an `afterAll` hook.
     *
     * @param fixtures - The fixtures of the hook.
     */
    public async putBack(fixtures: ITestDataFixtures): Promise<void> {
        // Playwright runs this hook also when the first one failed. Writing nothing would erase the value.
        if (Object.keys(this.#before).length === 0) {
            return;
        }
        const now = pick(await this.#calls.read(fixtures), ...this.#fields);
        if (!isDeepStrictEqual(now, this.#before)) {
            await this.#calls.write(fixtures, this.#before);
        }
    }
}
