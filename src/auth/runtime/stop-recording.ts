// Keeps what a login types out of reports and traces.

import type { BrowserContext } from '@playwright/test';

/** Where every object of Playwright finds the listener of the test runner. */
const CONNECTION = '_connection';

/** The listener, on the connection and on every object made through it. */
const INSTRUMENTATION = '_instrumentation';

/** Listens to nothing: every function that Playwright looks up on it does nothing. */
const SILENCE = new Proxy({}, { get: () => () => undefined });

/**
 * Explains that this version of Playwright records in a way that is not known here.
 *
 * @returns The error.
 */
function unknownPlaywright(): Error {
    return new Error(
        'This version of Playwright cannot keep the password of a UI login out of its reports, ' +
            'so nobody was signed in. Use a version that pw-booty-strap supports.',
    );
}

/**
 * Stops Playwright from recording a browser context: no steps in the report, no trace, no
 * screenshots.
 *
 * @remarks
 * A login can run while a test is recorded, because `apiAs` and clean-up only know during the test
 * who signs in. Playwright would then write each typed value into the title of a step, and the
 * submitted form into the trace. It has no public setting to leave out one context, so this gives
 * the context a view of its connection without the listener. Pages, frames and elements take the
 * connection from what they belong to. Other contexts are not affected.
 *
 * @param context - A new context without pages.
 * @throws An `Error` when this version of Playwright works in another way, so that a password is
 *   never recorded unnoticed.
 *
 * @internal
 */
export async function stopRecording(context: BrowserContext): Promise<void> {
    const connection: unknown = Reflect.get(context, CONNECTION);
    if (typeof connection !== 'object' || connection === null || !(INSTRUMENTATION in connection)) {
        throw unknownPlaywright();
    }
    const unheard = new Proxy(connection, {
        get: (target, name): unknown =>
            name === INSTRUMENTATION ? SILENCE : Reflect.get(target, name),
    });
    for (const owner of [context, context.request, context.tracing]) {
        // A property that cannot be written would leave the listener in place without an error.
        const isSet =
            Reflect.set(owner, CONNECTION, unheard) && Reflect.set(owner, INSTRUMENTATION, SILENCE);
        if (!isSet) {
            throw unknownPlaywright();
        }
    }
    // Does nothing when there is no trace.
    await context.tracing.stop();
}
