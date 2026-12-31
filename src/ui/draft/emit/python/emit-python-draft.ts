// Renders the first draft of a page object for Playwright in Python: a plain class, which needs nothing
// of this package.

import {
    namePattern,
    type IPageArea,
    type IPageLook,
    type IRoleQuery,
} from '../../../../lib/page-draft.ts';
import { areaNames, partNames, takeName } from '../../naming.ts';
import { DRAFT_NOTES } from '../emit-draft.ts';

/** The words that Python keeps for itself. */
const KEYWORDS =
    'and as assert async await break class continue def del elif else except finally for from global if import in is lambda nonlocal not or pass raise return try while with yield';

/** The same words, to look one up. */
const KEYWORD_SET: ReadonlySet<string> = new Set(KEYWORDS.split(' '));

/**
 * Whether Python allows a name.
 *
 * @param name - The name.
 * @returns `false` for one with a space, for example, and for a word that Python keeps for itself.
 *
 * @internal
 */
export function isPythonName(name: string): boolean {
    return /^[\p{XIDS}_]\p{XIDC}*$/u.test(name) && !KEYWORD_SET.has(name);
}

/** What every draft has already. */
const TAKEN: readonly string[] = ['goto', 'page'];

/** The longest line, as Python's usual formatters have it. */
const LONGEST_LINE = 88;

/**
 * Writes words as a name in Python.
 *
 * @param words - The words, such as `Sign` and `in`.
 * @returns The name, such as `sign_in`. Python reads two forms of a letter as one, so it has only one.
 */
function snakeCase(words: readonly string[]): string {
    return words.join('_').toLowerCase().normalize('NFKC');
}

/**
 * Writes a text as a Python literal.
 *
 * @param text - The text, which may come from a page.
 * @returns The source text.
 *
 * @internal
 */
export function literal(text: string): string {
    // Python has the escapes of JSON, which leaves these characters as they are.
    return JSON.stringify(text).replace(
        /[\u007f-\u009f\u2028\u2029]/gu,
        (character) => `\\u${character.charCodeAt(0).toString(16).padStart(4, '0')}`,
    );
}

/**
 * Writes the arguments that find an element by role.
 *
 * @param query - What to find.
 * @returns The source text, such as `"link", name="Help", exact=True`.
 */
function byRole(query: IRoleQuery): string {
    const { role, name, piece, level } = query;
    return [
        literal(role),
        ...(name === undefined
            ? []
            : piece === undefined
              ? [`name=${literal(name)}`, 'exact=True']
              : [`name=re.compile(${literal(namePattern(name, piece))})`]),
        ...(level === undefined ? [] : [`level=${String(level)}`]),
    ].join(', ');
}

/** Writes the attributes of one page object, and gives each a name of its own. */
class AttributeWriter {
    /** The names that are used. */
    readonly #taken = new Set([...TAKEN, ...KEYWORD_SET]);
    /** The names of the parts so far. */
    readonly #parts: string[] = [];

    /**
     * Lists the attributes that are parts of the page, and not areas around them.
     *
     * @returns Their names.
     */
    public get parts(): readonly string[] {
        return this.#parts;
    }

    /**
     * Writes the attributes for an area.
     *
     * @param area - The area.
     * @returns The lines, after a comment that names the area.
     */
    public area(area: IPageArea): readonly string[] {
        const [words = []] = areaNames(area);
        const lines = ['', `        # ${words.join(' ')}`];
        let root = 'page';
        if (area.scoped) {
            const name = this.#name(areaNames(area), ['area']);
            lines.push(this.#attribute(name, root, area));
            root = `self.${name}`;
        }
        for (const part of area.parts) {
            const names = partNames(part);
            // Names are used once on the whole page, so the area tells two of the same apart.
            const wanted = [...names, ...names.map((name) => [...words, ...name])];
            const from =
                part.within === undefined ? root : `${root}.get_by_role(${byRole(part.within)})`;
            const name = this.#name(wanted, ['part']);
            this.#parts.push(name);
            lines.push(this.#attribute(name, from, part));
        }
        return lines;
    }

    /**
     * Chooses a name.
     *
     * @param wanted - The words of the names, best first.
     * @param otherwise - The words for when Python allows none of those, as with one that starts with a digit.
     * @returns The name.
     */
    #name(wanted: readonly (readonly string[])[], otherwise: readonly string[]): string {
        const allowed = wanted.map(snakeCase).filter((name) => /^\p{XIDS}\p{XIDC}*$/u.test(name));
        return takeName(this.#taken, allowed.length === 0 ? [snakeCase(otherwise)] : allowed);
    }

    /**
     * Writes one attribute.
     *
     * @param name - Its name.
     * @param root - What to look inside.
     * @param query - What to find.
     * @returns The source text, on more lines when it is long.
     */
    #attribute(name: string, root: string, query: IRoleQuery): string {
        const start = `        self.${name} = ${root}.get_by_role(`;
        const line = `${start}${byRole(query)})`;
        return line.length <= LONGEST_LINE
            ? line
            : `${start}\n            ${byRole(query)}\n        )`;
    }
}

/**
 * Writes the attributes of a page object.
 *
 * @param look - What was on the page.
 * @returns The lines, and the names of the parts, which are the same each time.
 *
 * @internal
 */
export function attributesOf(look: IPageLook): {
    readonly lines: readonly string[];
    readonly parts: readonly string[];
} {
    const writer = new AttributeWriter();
    const lines = look.areas.flatMap((area) => writer.area(area));
    return { lines, parts: writer.parts };
}

/**
 * Renders the draft of a page object in Python.
 *
 * @param className - Its name.
 * @param look - What was on the page.
 * @returns The file content.
 *
 * @internal
 */
export function renderPythonDraft(className: string, look: IPageLook): string {
    const { lines: attributes } = attributesOf(look);
    const usesPattern = attributes.some((line) => line.includes('name=re.compile('));
    return [
        ...(usesPattern ? ['import re', ''] : []),
        'from playwright.sync_api import Page',
        '',
        '',
        ...DRAFT_NOTES.map((note) => `# ${note}`),
        `class ${className}:`,
        '    def __init__(self, page: Page) -> None:',
        '        self.page = page',
        ...attributes,
        '',
        '    def goto(self) -> None:',
        `        self.page.goto(${literal(look.path)})`,
        '',
    ].join('\n');
}
