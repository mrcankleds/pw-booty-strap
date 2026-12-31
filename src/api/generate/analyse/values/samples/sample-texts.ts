// Makes texts that meet the length, pattern and format of a schema.

import type { TJsonObject } from '../../../spec/json.ts';
import { quote } from '../../../../../generate/index.ts';
import { splitWords } from '../../normalise/index.ts';
import { limitOf } from './sample-ranges.ts';

/** The length of what `uniqueText` adds, with the hyphen before it. */
const UNIQUE_LENGTH = 9;

/**
 * The longest text that is written into a test.
 *
 * @internal
 */
export const LONGEST_TEXT = 10_000;

/** Characters that patterns are tried with. */
const PATTERN_CHARACTERS = ['A', 'a', '1', 'A1', 'a1', 'Aa1'] as const;

/** The longest text that is tried on a pattern. A slow pattern takes far too long on more. */
const LONGEST_PATTERN_TRY = 16;

/** A valid value for each format, for a new item and for what it changes to. */
const FORMATS: Readonly<Record<string, readonly [string, string]>> = {
    date: ['2030-01-15', '2030-02-16'],
    'date-time': ['2030-01-15T10:00:00Z', '2030-02-16T11:00:00Z'],
    time: ['10:00:00Z', '11:00:00Z'],
    duration: ['P1D', 'P2D'],
    uri: ['https://example.com/one', 'https://example.com/two'],
    url: ['https://example.com/one', 'https://example.com/two'],
    hostname: ['one.example.com', 'two.example.com'],
    ipv4: ['192.0.2.1', '192.0.2.2'],
    ipv6: ['2001:db8::1', '2001:db8::2'],
    byte: ['b25l', 'dHdv'],
};

/**
 * Finds a valid value for a format.
 *
 * @param format - The format, such as `date`.
 * @param variant - Which value to take.
 * @returns The value, or `undefined` for a format without one here. A `uuid` has none, because each is new.
 *
 * @internal
 */
export function formatText(format: unknown, variant: number): string | undefined {
    return typeof format === 'string' && Object.hasOwn(FORMATS, format)
        ? FORMATS[format]?.[variant % 2]
        : undefined;
}

/**
 * Writes a valid value for a format.
 *
 * @param format - The format.
 * @param variant - Which value to take.
 * @returns The value as source, or `undefined` for a format without one here.
 */
function formatCode(format: string, variant: number): string | undefined {
    const text = formatText(format, variant);
    if (text !== undefined) {
        return quote(text);
    }
    return format === 'uuid' ? 'crypto.randomUUID()' : undefined;
}

/** What a text starts with when its format does not allow any text. */
const STARTS: Readonly<Record<string, string>> = {
    email: 'test@example.com',
    // Passwords often need several kinds of characters.
    password: 'Secret-1',
};

/**
 * Makes a text within the limits.
 *
 * @param keywords - The keywords of the schema.
 * @param name - The name of the field, which the text starts with.
 * @param variant - Which value to take.
 * @returns The text as source, or `undefined` when it has a pattern or format that cannot be met.
 *
 * @internal
 */
export function textOf(keywords: TJsonObject, name: string, variant: number): string | undefined {
    const { pattern } = keywords;
    if (typeof pattern === 'string') {
        const text = textMatching(pattern, keywords);
        return text === undefined ? undefined : quote(text);
    }
    const format = String(keywords['format']);
    const usual = formatCode(format, variant);
    if (usual !== undefined) {
        return usual;
    }
    if (isUnknownFormat(keywords) || (limitOf(keywords, 'minLength') ?? 0) > LONGEST_TEXT) {
        return undefined;
    }
    const words = splitWords(name).join(' ').toLowerCase();
    const start = STARTS[format] ?? (words === '' ? 'text' : words);
    return uniqueCode(variant === 0 ? start : `new-${start}`, keywords);
}

/**
 * Whether any text is not enough for a format, such as that of a phone number or a file.
 *
 * @param keywords - The keywords of the schema.
 * @returns `true` for a format without a value or a start of its own.
 */
function isUnknownFormat(keywords: TJsonObject): boolean {
    const { format } = keywords;
    return format !== undefined && !(typeof format === 'string' && Object.hasOwn(STARTS, format));
}

/**
 * Writes a call that makes a text unique.
 *
 * @param start - What the text starts with.
 * @param keywords - The keywords of the schema.
 * @returns The call as source text.
 *
 * @internal
 */
export function uniqueCode(start: string, keywords: TJsonObject): string {
    const longest = limitOf(keywords, 'maxLength') ?? Infinity;
    const shortest = limitOf(keywords, 'minLength') ?? 0;
    const padded = start.padEnd(Math.min(shortest, LONGEST_TEXT) - UNIQUE_LENGTH, 'x');
    return padded.length + UNIQUE_LENGTH > longest
        ? `uniqueText(${quote(padded)}, ${String(longest)})`
        : `uniqueText(${quote(padded)})`;
}

/**
 * Looks for a simple text that a pattern accepts.
 *
 * @param pattern - The pattern.
 * @param keywords - The keywords of the schema, for the limits on the length.
 * @returns The text, or `undefined` when none of the simple ones fit.
 *
 * @internal
 */
export function textMatching(pattern: string, keywords: TJsonObject): string | undefined {
    const shortest = limitOf(keywords, 'minLength') ?? 0;
    const longest = limitOf(keywords, 'maxLength') ?? Infinity;
    const matches = patternTest(pattern);
    const lengths = Array.from({ length: LONGEST_PATTERN_TRY }, (_item, index) => index + 1).filter(
        (length) => length >= shortest && length <= longest,
    );
    return PATTERN_CHARACTERS.flatMap((characters) =>
        lengths.map((length) => characters.repeat(length).slice(0, length)),
    ).find(matches);
}

/**
 * Makes a check for a pattern.
 *
 * @param pattern - The pattern from the document.
 * @returns A function that tells whether a text matches. It is always `false` for a bad pattern.
 *
 * @internal
 */
export function patternTest(pattern: string): (text: string) => boolean {
    try {
        const expression = new RegExp(pattern, /\\p\{/iu.test(pattern) ? 'u' : '');
        return (text) => expression.test(text);
    } catch {
        return () => false;
    }
}
