// Values that no other test uses, for the data that tests create.

import { randomInt } from 'node:crypto';
import { uniqueEnding } from '../../../lib/unique-ending.ts';

/**
 * Makes a text that no other test uses, so that tests can run in parallel and more than once.
 *
 * @example
 * ```ts
 * uniqueText('Mug'); // 'Mug-3f9a1c2e'
 * uniqueText('sam@example.com'); // 'sam-3f9a1c2e@example.com'
 * ```
 *
 * @param text - What the text starts with. The unique part goes before the `@` of an email address.
 * @param maxLength - The most characters. The start is cut to make the text fit.
 * @returns The text with a unique ending.
 *
 * @public
 */
export function uniqueText(text: string, maxLength = Infinity): string {
    const at = text.lastIndexOf('@');
    const [start, rest] = at > 0 ? [text.slice(0, at), text.slice(at)] : [text, ''];
    const ending = uniqueEnding();
    const room = maxLength - rest.length - ending.length - 1;
    return room > 0
        ? `${start.slice(0, room)}-${ending}${rest}`
        : `${ending.slice(0, Math.max(1, maxLength - rest.length))}${rest}`;
}

/**
 * Makes a text of an exact length, to test a limit with. From eight characters on, no other test uses
 * the same one.
 *
 * @example
 * ```ts
 * textOfLength(12); // 'xxxx3f9a1c2e'
 * ```
 *
 * @param length - The number of characters.
 * @returns The text.
 *
 * @public
 */
export function textOfLength(length: number): string {
    return length < 1 ? '' : uniqueEnding().padStart(length, 'x').slice(-length);
}

/**
 * Makes a whole number that no other test is likely to use, for an identifier that the client chooses.
 *
 * @returns A number from a million up to the largest that every database accepts.
 *
 * @public
 */
export function uniqueNumber(): number {
    return randomInt(1_000_000, 2_147_483_647);
}
