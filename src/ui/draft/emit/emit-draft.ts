// Renders the first draft of a page object, which then belongs to the user.

import { keyOf, quote } from '../../../generate/index.ts';
import {
    namePattern,
    type IPageLook,
    type IPagePart,
    type IRoleQuery,
} from '../../../lib/page-draft.ts';
import { PACKAGE_FIXTURES } from '../../project-files.ts';
import { NameGiver } from '../naming.ts';

/** What every draft tells its reader, in any language. */
export const DRAFT_NOTES: readonly string[] = [
    'A first draft, written once by `pw-booty-strap draft`. It is yours to edit:',
    '- Give the parts the names that your team uses, and delete those that no test needs.',
    '- Read the names before you commit them. They come from the page, so check that none is private.',
    '- Add what appears later, such as dialogs and messages. A draft cannot see them.',
];

/** The function that declares each kind of control. */
const FACTORIES: Readonly<Record<string, string>> = {
    button: 'button',
    checkbox: 'checkbox',
    link: 'link',
    menuitem: 'menuItem',
    radio: 'radio',
    searchbox: 'textInput',
    slider: 'slider',
    spinbutton: 'textInput',
    switch: 'toggleSwitch',
    tab: 'tab',
    textbox: 'textInput',
};

/** The component for what has items, and the setting that lists them. */
const COMPONENTS: Readonly<Record<string, readonly [name: string, setting: string]>> = {
    combobox: ['Select', 'options'],
    table: ['Table', 'columns'],
};

/**
 * Writes a name, as text or as a pattern for a piece of it.
 *
 * @param query - What to find.
 * @param name - Its name.
 * @returns The source text.
 */
function nameSource(query: IRoleQuery, name: string): string {
    const { piece } = query;
    return piece === undefined ? quote(name) : new RegExp(namePattern(name, piece)).toString();
}

/**
 * Writes the call that finds an element by role.
 *
 * @param query - What to find.
 * @returns The source text, such as `getByRole('link', { name: 'Help', exact: true })`.
 */
function byRole(query: IRoleQuery): string {
    const { role, name, piece, level } = query;
    const options = [
        ...(name === undefined ? [] : [`name: ${nameSource(query, name)}`]),
        ...(name === undefined || piece !== undefined ? [] : ['exact: true']),
        ...(level === undefined ? [] : [`level: ${String(level)}`]),
    ].join(', ');
    return `getByRole(${quote(role)}${options === '' ? '' : `, { ${options} }`})`;
}

/** Writes the file, and notes what it has to import. */
class DraftWriter {
    /** What the file imports. */
    readonly #imports = new Set(['definePage']);
    /** Gives the names. */
    readonly #names = new NameGiver();

    /**
     * Writes the file.
     *
     * @param className - The page object.
     * @param look - What was on the page.
     * @returns The file content.
     */
    public file(className: string, look: IPageLook): string {
        const sections = look.areas.flatMap(({ parts, scoped = false, ...area }) => {
            const name = keyOf(this.#names.section(area));
            if (scoped) {
                this.#imports.add('within');
            }
            return [
                `        ${name}: ${scoped ? `within((page) => page.${byRole(area)}, {` : '{'}`,
                ...this.#parts(parts, scoped),
                scoped ? '        }),' : '        },',
            ];
        });
        // Classes come first, as in the guides.
        const imports = [...this.#imports].sort((one, other) => (one < other ? -1 : 1)).join(', ');
        return [
            `import { ${imports} } from ${quote(PACKAGE_FIXTURES)};`,
            '',
            ...DRAFT_NOTES.map((note) => `// ${note}`),
            `export class ${className} extends definePage({`,
            `    path: ${quote(look.path)},`,
            '    sections: {',
            ...sections,
            '    },',
            '}) {}',
            '',
        ].join('\n');
    }

    /**
     * Writes the parts of a section.
     *
     * @param parts - The parts.
     * @param scoped - Whether the section has its own component methods.
     * @returns A line for each.
     */
    #parts(parts: readonly IPagePart[], scoped: boolean): readonly string[] {
        const names = this.#names.parts(parts, scoped);
        return parts.map(
            (part, index) => `            ${keyOf(names[index] ?? '')}: ${this.#part(part)},`,
        );
    }

    /**
     * Writes one part.
     *
     * @param part - The part.
     * @returns The source text.
     */
    #part(part: IPagePart): string {
        const { role, name, within, items } = part;
        const factory = FACTORIES[role];
        if (factory !== undefined && within === undefined && name !== undefined) {
            this.#imports.add(factory);
            return `${factory}(${nameSource(part, name)})`;
        }
        const area = within === undefined ? '' : `${byRole(within)}.`;
        const locator = `root.${area}${byRole(part)}`;
        const component = COMPONENTS[role];
        if (component !== undefined && items !== undefined) {
            const [componentName, setting] = component;
            this.#imports.add(componentName);
            // Laid out as a formatter would, because it seldom fits on one line.
            return [
                '(root) =>',
                `                new ${componentName}(${locator}, {`,
                `                    ${setting}: ${this.#items(items)},`,
                '                })',
            ].join('\n');
        }
        if (factory === undefined) {
            return `(root) => ${locator}`;
        }
        this.#imports.add(factory);
        return `${factory}((root) => ${locator})`;
    }

    /**
     * Writes the columns of a table or the options of a dropdown.
     *
     * @param items - What the page calls them.
     * @returns The source text.
     */
    #items(items: readonly string[]): string {
        const names = this.#names.items(items);
        const members = items.map((item, index) => `${keyOf(names[index] ?? '')}: ${quote(item)}`);
        return `{ ${members.join(', ')} }`;
    }
}

/**
 * Renders the draft of a page object.
 *
 * @param className - Its name.
 * @param look - What was on the page.
 * @returns The file content.
 *
 * @internal
 */
export function renderDraft(className: string, look: IPageLook): string {
    return new DraftWriter().file(className, look);
}
