// Decides which names can go in a file that is committed. A page shows people's details and values
// that change, and neither belongs in a page object.

import type { IRoleQuery } from '../../../lib/page-draft.ts';

/** The longest name that is a label. A longer one is a text. */
const LONGEST = 60;

/** An email address, a price or percentage, or a number as long as those of phones and accounts. */
const DETAIL = /\S@\S|[\p{Sc}%]|\p{Nd}(?:[ ().-]*\p{Nd}){4}/u;

/**
 * A name that speaks to or of somebody, such as "Hello, Sam" or "Sam's account". It knows how some
 * other languages greet a visitor; the user reads a draft before using it.
 */
const PERSON =
    /^(?:hi|hello|welcome|(?:signed|logged) in as)\b|['’]s\b|^(?:bonjour|bienvenue|hallo|willkommen|angemeldet als|connectée? en tant que|hola|bienvenid[oa]|olá|bem-vind[oa]|ciao|benvenut[oa])(?!\p{L})|^¡(?:hola|bienvenid)|^(?:مرحبا|أهلا|اهلا)|\p{L} ?(?:さん|様)(?!\p{L})|^ようこそ/iu;

/** The same text twice, as when a picture of somebody is followed by their name. */
const TWICE = /^(?<text>.+) \k<text>$/u;

/** What a name can hold without showing it: icons of an icon font, and marks without a width. */
const UNSEEN = /[\p{Co}\u00AD\u200B\u200E\u200F\u2060\uFEFF]+/u;

/** A number that stands alone, unlike that in "OAuth2". */
const NUMBER = /(?<![\p{L}\p{Nd}])\p{Nd}/u;

/** A number of items at the end, such as "Basket (2)" or "Messages 14". */
const COUNT = /[\s:]*(?:[(（]\p{Nd}+\+?[)）]|\[\p{Nd}+\+?\]|\s\p{Nd}+\+?)$/u;

/** What a draft finds something by. */
type TStableName = Pick<IRoleQuery, 'name' | 'piece'>;

/**
 * Finds the longest text in a name that a person can see.
 *
 * @param name - The accessible name.
 * @returns The text, which is the whole name for nearly all of them.
 */
function seenText(name: string): string {
    const texts = name.split(UNSEEN).map((text) => text.trim());
    return texts.reduce((longest, text) => (text.length > longest.length ? text : longest), '');
}

/**
 * Whether a text is a label, and not a value, a detail of somebody or a longer text.
 *
 * @param text - The text.
 * @returns `true` when it can be in a file.
 */
function isLabel(text: string): boolean {
    return (
        text.length <= LONGEST &&
        /\p{L}/u.test(text) &&
        ![DETAIL, PERSON, TWICE].some((pattern) => pattern.test(text))
    );
}

/**
 * Finds the part of a name that stays the same and says nothing about anybody.
 *
 * @param name - The accessible name.
 * @param isField - Whether it is the label of a field, where a number is part of it, as in
 * "Address line 2".
 * @returns The name, or its start when a number of items follows, or `undefined` when it is not safe
 * to write down.
 *
 * @internal
 */
export function stableName(name: string, isField: boolean): TStableName | undefined {
    const seen = seenText(name);
    if (!isLabel(seen)) {
        return undefined;
    }
    const isWhole = seen === name;
    if (isField || !NUMBER.test(seen)) {
        return isWhole ? { name } : { name: seen, piece: 'part' };
    }
    const start = seen.replace(COUNT, '');
    return start === '' || NUMBER.test(start)
        ? undefined
        : { name: start, piece: isWhole ? 'start' : 'part' };
}
