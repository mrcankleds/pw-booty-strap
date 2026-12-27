// Reads the text that Playwright's `ariaSnapshot()` gives, which is a small and fixed part of YAML.

/**
 * An element as assistive technology sees it.
 *
 * @internal
 */
export interface ISnapshotNode {
    /** Its ARIA role. */
    readonly role: string;
    /** Its accessible name, or an empty string. */
    readonly name: string;
    /** The level of a heading. */
    readonly level: number | undefined;
    /** What is inside it. */
    readonly children: readonly ISnapshotNode[];
}

/** A line of a snapshot: its indent, and what follows the dash. */
const LINE = /^( *)- (.+)$/u;

/** A key that YAML needs quotes for. A quote inside it is doubled. */
const QUOTED_KEY = /^'((?:[^']|'')*)'.*$/u;

/** An element: its role, its name as a JSON string, and its states. Properties start with a slash. */
const ELEMENT = /^([a-z]+)(?: ("(?:[^"\\]|\\.)*"))?((?: \[[^\]]*\])*)(?::|$)/u;

/** The state that gives the level of a heading. */
const LEVEL = /\[level=(\d+)\]/u;

/** An element of which the children are still to be read. */
interface IOpenNode extends ISnapshotNode {
    /** What is inside it so far. */
    readonly children: ISnapshotNode[];
}

/**
 * Reads one line.
 *
 * @param text - The line without its indent and dash.
 * @returns The element, or `undefined` for text and for properties.
 */
function readElement(text: string): IOpenNode | undefined {
    const key = text.replace(QUOTED_KEY, (_line, quoted: string) => quoted.replaceAll("''", "'"));
    const [, role = 'text', name = '""', states = ''] = ELEMENT.exec(key) ?? [];
    if (role === 'text') {
        return undefined;
    }
    const level = LEVEL.exec(states);
    return {
        role,
        name: String(JSON.parse(name)).trim(),
        level: level === null ? undefined : Number(level[1]),
        children: [],
    };
}

/**
 * Reads a snapshot. The values of fields and any other text are dropped here, because they can be
 * somebody's details.
 *
 * @param text - What `ariaSnapshot()` gave.
 * @returns The outermost elements.
 *
 * @internal
 */
export function readSnapshot(text: string): readonly ISnapshotNode[] {
    const top: ISnapshotNode[] = [];
    /** The elements that the current line can be inside, from the outside in. */
    let open: readonly { readonly indent: number; readonly node: IOpenNode }[] = [];
    for (const line of text.split('\n')) {
        const [, { length: indent } = '', content = ''] = LINE.exec(line) ?? [];
        const node = readElement(content);
        if (node !== undefined) {
            open = open.filter((outer) => outer.indent < indent);
            (open.at(-1)?.node.children ?? top).push(node);
            open = [...open, { indent, node }];
        }
    }
    return top;
}
