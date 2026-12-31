// Turns what a page says into names for code: the class, its file, its sections and its parts.

import type { IPagePart, IRoleQuery } from '../../lib/page-draft.ts';
import type { TComponentName } from '../../pom/base/index.ts';
import type { TPageName } from '../../pom/templates/types.ts';
import { matchesPattern, type IPagePattern } from '../page-pattern.ts';

/** The most words in a name. */
const MOST_WORDS = 4;

/** The names that a section cannot have, because every page has them already. */
const TAKEN = {
    api: true,
    constructor: true,
    goto: true,
    page: true,
    path: true,
    root: true,
    then: true,
    util: true,
    waitUntilReady: true,
} as const satisfies Record<TPageName, true>;

/** The part names that would collide with the methods or properties of a scoped section. */
const COMPONENT_NAMES = {
    api: true,
    constructor: true,
    expectHidden: true,
    expectVisible: true,
    isVisible: true,
    locators: true,
    requireLocator: true,
    root: true,
    then: true,
} as const satisfies Record<TComponentName, true>;

/** What each area is called when it has no name of its own, or cannot use it. */
const AREA_NAMES: Readonly<Record<string, string>> = {
    alertdialog: 'dialog',
    banner: 'header',
    complementary: 'sidebar',
    contentinfo: 'footer',
};

/** The areas of which a page has one, so that a name adds nothing. */
const SINGLE_AREAS: ReadonlySet<string> = new Set(['banner', 'contentinfo', 'main']);

/** What is added to the name of a part when another part has that name already. */
const KINDS: Readonly<Record<string, string>> = {
    combobox: 'dropdown',
    menuitem: 'menu item',
    searchbox: 'field',
    spinbutton: 'field',
    textbox: 'field',
};

/** An id in an address, which says nothing about the kind of page: a number, a UUID or a hash. */
const ID = /^(?:\d+|(?=.*\d)[\da-f-]{8,})$/iu;

/**
 * Splits a text into words, without accents where that leaves plain letters.
 *
 * @param text - The text.
 * @returns The words.
 */
function wordsOf(text: string): readonly string[] {
    const plain = text.normalize('NFD').replace(/\p{M}/gu, '');
    // In other scripts the marks are part of the letters.
    const isLatin = !/(?=\P{ASCII})\p{L}/u.test(plain);
    const letters = (isLatin ? plain : text).replace(/['’]/gu, '');
    return letters.match(/[\p{L}\p{M}\p{N}]+/gu) ?? [];
}

/**
 * Writes a word with a capital letter.
 *
 * @param word - The word.
 * @returns It, such as `Sign`.
 */
function capitalised(word: string): string {
    return word.charAt(0).toUpperCase() + word.slice(1);
}

/**
 * Splits a text into the words of a name.
 *
 * @param text - The text, such as "Sign in".
 * @returns The first words, or none when the text has no letters or digits.
 */
function nameWords(text: string): readonly string[] {
    return wordsOf(text).slice(0, MOST_WORDS);
}

/**
 * Writes words as the name of a property in TypeScript.
 *
 * @param words - The words, such as `Sign` and `in`.
 * @returns The name, such as `signIn`, or an empty string when there are no words.
 */
function camelCase(words: readonly string[]): string {
    const [first = '', ...rest] = words;
    const start =
        first === first.toUpperCase()
            ? first.toLowerCase()
            : first.charAt(0).toLowerCase() + first.slice(1);
    return start + rest.map(capitalised).join('');
}

/**
 * Writes a text as the name of a property in TypeScript.
 *
 * @param text - The text, such as "Sign in".
 * @returns The name, such as `signIn`, or an empty string when the text has no letters or digits.
 *
 * @internal
 */
export function propertyName(text: string): string {
    return camelCase(nameWords(text));
}

/**
 * Reads a part of an address as a person would.
 *
 * @param segment - The part, such as `caf%C3%A9`.
 * @returns The text, or the part as it is when its codes are broken.
 */
function decoded(segment: string): string {
    try {
        return decodeURIComponent(segment);
    } catch {
        return segment;
    }
}

/**
 * Names a page object after its address.
 *
 * @param address - The address, such as `/account/orders/17`.
 * @returns The name, such as `AccountOrdersPage`, or `undefined` when the address has no words.
 *
 * @internal
 */
export function classNameOf(address: string): string | undefined {
    const url = new URL(address, 'http://localhost');
    const route = /^#!?(?<path>\/[^?]*)/u.exec(url.hash)?.groups?.['path'] ?? url.pathname;
    const segments = route.split('/').filter((segment) => segment !== '');
    if (segments.length === 0) {
        return 'HomePage';
    }
    const words = segments
        .filter((segment) => !ID.test(segment))
        .slice(-2)
        .flatMap((segment) => wordsOf(decoded(segment).replace(/\.\w+$/u, '')));
    const name = words.map(capitalised).join('');
    if (!isClassName(name)) {
        return undefined;
    }
    return name.endsWith('Page') ? name : `${name}Page`;
}

/**
 * Whether a text can be the name of a page object, and of its file.
 *
 * @param name - The text.
 * @returns `true` for a name that starts with a capital letter.
 *
 * @internal
 */
export function isClassName(name: string): boolean {
    return /^[A-Z][A-Za-z\d]*$/u.test(name);
}

/**
 * Names the file of a page object the way that the project names the others.
 *
 * @param className - The page object, such as `LoginPage`.
 * @param others - The names of the files beside it.
 * @param extension - The extension of the file that exports the page objects.
 * @returns The name: `LoginPage.ts`, or `login.page.ts` where files are named like that.
 *
 * @internal
 */
export function fileNameOf(
    className: string,
    others: readonly string[],
    extension: string,
): string {
    if (!others.some((name) => /\.page\.\w+$/u.test(name))) {
        return `${className}${extension}`;
    }
    return `${kebabName(className)}.page${extension}`;
}

/**
 * Writes the name of a page object in lower case, without the word that they all end with.
 *
 * @param className - The page object, such as `SignInPage`.
 * @returns The name, such as `sign-in`.
 */
function kebabName(className: string): string {
    const words = className.replace(/Page$/u, '').replace(/(?<=[a-z\d])(?=[A-Z])/gu, '-');
    return words === '' ? 'page' : words.toLowerCase();
}

/**
 * Names the file of a page object in Python.
 *
 * @param className - The page object, such as `SignInPage`.
 * @returns The name, such as `sign_in_page.py`.
 *
 * @internal
 */
export function pythonFileName(className: string): string {
    const name = kebabName(className).replaceAll('-', '_');
    return name === 'page' ? 'page.py' : `${name}_page.py`;
}

/**
 * Names the file of a page object so that a pattern finds it.
 *
 * @param className - The page object, such as `LoginPage`.
 * @param pattern - The pattern.
 * @returns The name, such as `LoginPage.ts` for `*Page.ts`, and `login.page.ts` for `*.page.ts`.
 *
 * @internal
 */
export function matchingFileName(className: string, pattern: IPagePattern): string {
    const { start, end, extension } = pattern;
    const plain = `${className}${extension}`;
    return matchesPattern(pattern, plain) ? plain : `${start}${kebabName(className)}${end}`;
}

/**
 * Chooses the first name that is free, and takes it.
 *
 * @param taken - The names that are used.
 * @param wanted - The names, best first.
 * @returns The name, with a number if none is free.
 *
 * @internal
 */
export function takeName(taken: Set<string>, wanted: readonly string[]): string {
    const names = wanted.filter((name) => name !== '');
    const last = names.at(-1) ?? 'part';
    let name = names.find((candidate) => !taken.has(candidate));
    for (let number = 2; name === undefined; number += 1) {
        name = taken.has(`${last}${String(number)}`) ? undefined : `${last}${String(number)}`;
    }
    taken.add(name);
    return name;
}

/**
 * Lists the names that suit an area.
 *
 * @param area - The area.
 * @returns The words of each name, best first.
 *
 * @internal
 */
export function areaNames(area: IRoleQuery): readonly (readonly string[])[] {
    const { role, name = '' } = area;
    const usual = AREA_NAMES[role] ?? role;
    if (SINGLE_AREAS.has(role)) {
        return [[usual]];
    }
    // "Main" is a common name for the navigation, and says little without that word.
    const isNavigation = role === 'navigation' && !/\bnav/iu.test(name);
    const own = nameWords(isNavigation && name !== '' ? `${name} navigation` : name);
    return own.length === 0 ? [[usual]] : [own, nameWords(`${name} ${usual}`)];
}

/**
 * Lists the names that suit a part.
 *
 * @param part - The part.
 * @returns The words of each name, best first.
 *
 * @internal
 */
export function partNames(part: IPagePart): readonly (readonly string[])[] {
    const { role, name = '', level } = part;
    const kind = KINDS[role] ?? role;
    if (level === 1) {
        return [['title']];
    }
    const own = nameWords(name);
    const withKind = [...own, ...kind.split(' ')];
    return role === 'heading' || own.length === 0 ? [withKind] : [own, withKind];
}

/** Gives the names in a TypeScript page object, each used once. */
export class NameGiver {
    /** The names of sections, and those that every object has. */
    readonly #sections = new Set<string>([
        ...Object.keys(TAKEN),
        ...Object.getOwnPropertyNames(Object.prototype),
    ]);

    /**
     * Names a section.
     *
     * @param area - The area that it is for.
     * @returns The name.
     */
    public section(area: IRoleQuery): string {
        const names = areaNames(area);
        const wanted = [...names, [...(names[0] ?? []), 'section']];
        return takeName(this.#sections, wanted.map(camelCase));
    }

    /**
     * Names the parts of one section.
     *
     * @param parts - The parts.
     * @param scoped - Whether the section itself has methods and properties.
     * @returns The name of each, in the same order.
     */
    public parts(parts: readonly IPagePart[], scoped = false): readonly string[] {
        const taken = new Set<string>(
            scoped
                ? [...Object.keys(COMPONENT_NAMES), ...Object.getOwnPropertyNames(Object.prototype)]
                : [],
        );
        return parts.map((part) => takeName(taken, partNames(part).map(camelCase)));
    }

    /**
     * Names the columns of a table or the options of a dropdown.
     *
     * @param items - What the page calls them.
     * @returns The name of each, in the same order.
     */
    public items(items: readonly string[]): readonly string[] {
        const taken = new Set<string>();
        return items.map((item) => takeName(taken, [propertyName(item), 'item']));
    }
}
