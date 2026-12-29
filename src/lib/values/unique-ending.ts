// The ending that makes a text unique, and how to tell a text that has one.

import { randomUUID } from 'node:crypto';

/** The number of characters that make a text unique. */
const ENDING_LENGTH = 8;

/** A text that ends in `-` and a unique ending, maybe followed by the rest of an email address. */
const UNIQUE_TEXT = new RegExp(String.raw`-[\da-f]{${String(ENDING_LENGTH)}}(?:@\S+)?$`, 'u');

/**
 * Makes an ending that no other text has.
 *
 * @returns Eight hexadecimal characters.
 *
 * @internal
 */
export function uniqueEnding(): string {
    return randomUUID().slice(0, ENDING_LENGTH);
}

/**
 * Whether a value is a text that `uniqueText` made, so that finding it on a page proves something.
 *
 * @param value - The value.
 * @returns `true` for such a text.
 *
 * @internal
 */
export function hasUniqueEnding(value: unknown): value is string {
    return typeof value === 'string' && UNIQUE_TEXT.test(value);
}
