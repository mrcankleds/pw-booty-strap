// The value of an endpoint that holds one thing, such as `/settings`, so that tests can put it back.

import { isDeepStrictEqual } from 'node:util';
import { test } from '@playwright/test';
import type { ITestDataFixtures } from '../../types/index.ts';
import { lockValue } from '../clean-up/index.ts';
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
 * Where an {@link OriginalValue} is.
 *
 * @public
 */
export interface IValuePlace {
    /** The slug of the API. */
    readonly slug: string;
    /** The endpoint's path. */
    readonly endpoint: string;
}

/**
 * What an endpoint held before the tests of a file changed it.
 *
 * @remarks
 * Nothing is written when the value could not be read first, or when no test changed it.
 *
 * From the reading until it is put back, tests of the same endpoint in other workers wait, such as
 * those of another project. That holds for runs in the same folder, not on other machines.
 *
 * @example
 * ```ts
 * const original = DATA.original('/settings', ['theme'], {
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
    /** The API and the endpoint. */
    readonly #place: IValuePlace;
    /** The fields that tests change. */
    readonly #fields: readonly string[];
    /** Reads and writes the value. */
    readonly #calls: IOriginalValueCalls;
    /** Those fields as they were, once read. */
    #before: Record<string, unknown> = {};
    /** Lets other workers use the value, while this one keeps them out. */
    #release: (() => Promise<void>) | undefined;

    /**
     * Describes the value.
     *
     * @param place - The API and the endpoint that holds it.
     * @param fields - The fields that tests change.
     * @param calls - How it is read and written.
     */
    public constructor(place: IValuePlace, fields: readonly string[], calls: IOriginalValueCalls) {
        this.#place = place;
        this.#fields = fields;
        this.#calls = calls;
    }

    /**
     * Waits until no other worker uses the value, then reads it. Call it in a `beforeAll` hook.
     *
     * @remarks
     * The wait does not count towards the timeout of the hook.
     *
     * @param fixtures - The fixtures of the hook.
     * @throws An `Error` when another worker keeps the value for more than ten minutes.
     */
    public async read(fixtures: ITestDataFixtures): Promise<void> {
        this.#release ??= await this.#lock();
        this.#before = pick(await this.#calls.read(fixtures), ...this.#fields);
    }

    /**
     * Puts the value back if a test changed it, and lets other workers use it. Call it in an
     * `afterAll` hook.
     *
     * @param fixtures - The fixtures of the hook.
     */
    public async putBack(fixtures: ITestDataFixtures): Promise<void> {
        try {
            await this.#restore(fixtures);
        } finally {
            await this.#release?.();
            this.#release = undefined;
        }
    }

    /**
     * Keeps other workers from using the value, and gives the hook its time back.
     *
     * @returns A function that lets them use it.
     */
    async #lock(): Promise<() => Promise<void>> {
        const info = test.info();
        const { timeout } = info;
        const started = Date.now();
        info.setTimeout(0);
        const release = await lockValue(this.#place.slug, this.#place.endpoint);
        if (timeout > 0) {
            info.setTimeout(timeout + Date.now() - started);
        }
        return release;
    }

    /**
     * Writes the value as it was, if a test changed it.
     *
     * @param fixtures - The fixtures of the hook.
     */
    async #restore(fixtures: ITestDataFixtures): Promise<void> {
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
