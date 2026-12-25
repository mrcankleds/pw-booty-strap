// Gives a test or hook that signs somebody in more time, as the sign-in is not its own work.

import type { TestInfo } from '@playwright/test';

/** How much longer the hooks of a test may take, in milliseconds, because of who signed in there. */
const EXTRA_HOOK_TIME = new WeakMap<TestInfo, number>();

/**
 * Gives a test, or its running hook, as much more time as one test has.
 *
 * @remarks
 * `testInfo.timeout` is always the time of the test. While a hook runs, `setTimeout` changes the time
 * of the hook instead, which cannot be read. So a hook's time is counted here, and replaces what the
 * hook has set with `test.setTimeout()`.
 *
 * @param testInfo - The running test, which has a time limit.
 * @returns Takes back what was not needed, given how long it took in milliseconds.
 */
function extendTime(testInfo: TestInfo): (spent: number) => void {
    const { timeout: allowance } = testInfo;
    const extra = (EXTRA_HOOK_TIME.get(testInfo) ?? 0) + allowance;
    // Never less than a hook already has: Playwright would stop it at once.
    testInfo.setTimeout(allowance + extra);
    if (testInfo.timeout === allowance) {
        EXTRA_HOOK_TIME.set(testInfo, extra);
        return (spent) => {
            const left = (EXTRA_HOOK_TIME.get(testInfo) ?? 0) - allowance + spent;
            EXTRA_HOOK_TIME.set(testInfo, left);
            testInfo.setTimeout(allowance + left);
        };
    }
    testInfo.setTimeout(allowance + allowance);
    // Adds and subtracts, because several people can sign in at the same time.
    return (spent) => {
        testInfo.setTimeout(testInfo.timeout - allowance + spent);
    };
}

/**
 * Signs somebody in during a test or hook, without using up its own time.
 *
 * @typeParam T - What signing in gives.
 * @param testInfo - The running test.
 * @param signIn - Signs in. It stops by itself after as much time as one test has.
 * @returns What signing in gave.
 */
export async function withTimeOfItsOwn<T>(
    testInfo: TestInfo,
    signIn: () => Promise<T>,
): Promise<T> {
    if (testInfo.timeout === 0) {
        return signIn();
    }
    const start = performance.now();
    const takeBack = extendTime(testInfo);
    try {
        return await signIn();
    } finally {
        takeBack(Math.ceil(performance.now() - start));
    }
}
