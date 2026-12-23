import { AsyncLocalStorage } from 'node:async_hooks';
import { test } from '@playwright/test';

/** Why something could not be made, while no test may be skipped for it yet. */
class SkipReason extends Error {}

/** Set while something is made that several tests share. */
const DEFERRED = new AsyncLocalStorage<true>();

/**
 * Skips the running test.
 *
 * @param reason - Why, for the report.
 * @throws Playwright's own signal that ends the test.
 *
 * @internal
 */
export function skipTest(reason: string): never {
    if (DEFERRED.getStore() === true) {
        throw new SkipReason(reason);
    }
    test.info().skip(true, reason);
    throw new Error(reason);
}

/**
 * Makes something in a `beforeAll` hook, where a skip or an error would end every test of the file.
 * Here it only ends those that ask for the result.
 *
 * @typeParam T - What is made.
 * @param make - Makes it.
 * @returns A function for the tests: it gives the result, skips the test, or throws the error.
 *
 * @internal
 */
export async function deferOutcome<T>(make: () => Promise<T>): Promise<() => T> {
    try {
        const value = await DEFERRED.run(true, make);
        return () => value;
    } catch (error: unknown) {
        return () => {
            if (error instanceof SkipReason) {
                skipTest(error.message);
            }
            throw error;
        };
    }
}
