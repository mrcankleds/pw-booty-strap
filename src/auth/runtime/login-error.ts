// Turns whatever a UI login threw into an error that names the identity and the failed step, and
// that repeats nothing the login typed.

import { stripVTControlCharacters } from 'node:util';

/**
 * The lines after the first that may be repeated: which locator was waited for, and what was wrong
 * with the element. Every other line is left out, because Playwright's call log quotes what was
 * typed (`fill("…")`) and the attributes of elements.
 */
const SAFE_DETAIL =
    /^\s*(?:-\s+)?(?:\d+ × )?((?:waiting for|Locator:|Timeout:|Error:|element (?:is|was) ).*)$/u;

/** A web address inside a message. */
const WEB_ADDRESS = /https?:\/\/[^\s"'`<>]+/giu;

/**
 * The line that says which call of Playwright failed, such as `locator.fill: Timeout 900ms exceeded.` or
 * `expect(locator).toBeVisible() failed`.
 */
const FAILED_CALL =
    /^\s*(?:(?:Error: )?(?:apiRequestContext|apiResponse|browserContext|elementHandle|frame|jsHandle|keyboard|locator|mouse|page|request|response|touchscreen)\.\w+: |(?:Error: |Timed out \d+ms waiting for )?expect\()/u;

/** What stands for a value that the login was given. */
const HIDDEN = '[hidden]';

/** Playwright's error for `press()`, which quotes its argument: a password typed by mistake. */
const UNKNOWN_KEY = /(Unknown key).*$/u;

/** A line of a stack trace that names a place in the code. */
const STACK_FRAME = /^\s+at /u;

/**
 * Shortens a web address to its origin and path, because the rest can hold credentials.
 *
 * @param address - The address.
 * @returns The address without user information, query and fragment.
 */
function withoutSecrets(address: string): string {
    const url = URL.parse(address);
    return url === null ? 'an address' : `${url.origin}${url.pathname}`;
}

/**
 * Hides the values that a login was given, also as they are written in an address or in quotes.
 *
 * @param text - Any text.
 * @param values - The values.
 * @returns The text without them.
 */
function withoutValues(text: string, values: readonly string[]): string {
    return values
        .filter((value) => value !== '')
        .flatMap((value) => [value, encodeURIComponent(value), JSON.stringify(value).slice(1, -1)])
        .toSorted((one, other) => other.length - one.length)
        .reduce((left, value) => left.replaceAll(value, HIDDEN), text);
}

/**
 * Keeps what identifies the failed step of a login, and drops everything that can hold a value.
 *
 * @param error - What the login threw.
 * @param values - The values that the login was given.
 * @returns For an error of Playwright, the call that failed, then the lines that name a locator or the
 *   state of its element. Any other message is left out, because it can hold anything.
 */
function safeMessage(error: Error, values: readonly string[]): string {
    const lines = withoutValues(stripVTControlCharacters(error.message), values)
        .replace(WEB_ADDRESS, withoutSecrets)
        .split('\n');
    const failed = lines.findIndex((line) => FAILED_CALL.test(line));
    const call = lines[failed];
    if (call === undefined) {
        return 'it threw an error of its own. The message is left out, because it could hold a password. The stack trace shows where.';
    }
    const details = lines.slice(failed + 1).flatMap((line) => SAFE_DETAIL.exec(line)?.[1] ?? []);
    return [call.trim().replace(UNKNOWN_KEY, '$1'), ...new Set(details)].join('\n  - ');
}

/**
 * Reads the stack frames of an error, but no line of its message that looks like one.
 *
 * @param error - What the login threw.
 * @param values - The values that the login was given.
 * @returns The lines that name a place in the code.
 */
function framesOf(error: Error, values: readonly string[]): readonly string[] {
    const { message, stack = '' } = error;
    const start = stack.indexOf(message);
    const frames =
        start === -1 ? withoutValues(stack, values) : stack.slice(start + message.length);
    return frames.split('\n').filter((line) => STACK_FRAME.test(line));
}

/**
 * Explains why an identity could not log in.
 *
 * @remarks
 * The original error is deliberately not the `cause`, because reporters print causes, and a
 * Playwright call log quotes every value that `fill` typed. Its stack frames are kept, so that the
 * report still points at the line of the login that failed. The text of a locator is repeated, without
 * the values that the login was given.
 *
 * @param identity - The identity name.
 * @param error - What the login threw.
 * @param values - The values that the login was given, such as the password.
 * @returns The error to throw instead.
 *
 * @internal
 */
export function loginError(
    identity: string,
    error: unknown,
    values: readonly string[] = [],
): Error {
    const reason = error instanceof Error ? safeMessage(error, values) : 'it threw no Error';
    const explained = new Error(
        `The login of the identity "${identity}" failed: ${reason}\n` +
            'Correct that step of its login function. Run with `--headed` to watch the login.',
    );
    const frames = error instanceof Error ? framesOf(error, values) : [];
    if (frames.length > 0) {
        explained.stack = [`${explained.name}: ${explained.message}`, ...frames].join('\n');
    }
    return explained;
}
