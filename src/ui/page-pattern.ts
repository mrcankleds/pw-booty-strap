// Reads `ui.pages` when it is a pattern. On its own, because every test run checks the settings.

/**
 * Which files hold page objects.
 *
 * @internal
 */
export interface IPagePattern {
    /** The pattern as written, for messages. */
    readonly text: string;
    /** The folder that it starts in, relative to the project root. */
    readonly folder: string;
    /** Whether it looks in the folders below that one too. */
    readonly isDeep: boolean;
    /** What the name of a file starts with. */
    readonly start: string;
    /** What the name of a file ends with, such as `.page.ts`. */
    readonly end: string;
    /** The last part of that, such as `.ts`. */
    readonly extension: string;
}

/**
 * Matches a folder, an optional `**` and a file name with one `*`. Other special characters are left
 * out, so that a pattern means the same everywhere.
 */
const PATTERN =
    /^(?<folder>(?:[^*]*\/)?)(?<deep>\*\*\/)?(?<start>[^*/?[\]{}()!+@]*)\*(?<end>[^*/?[\]{}()!+@]*\.[cm]?[jt]sx?)$/u;

/**
 * Whether a text is meant as a pattern, and not as the path of one file.
 *
 * @param text - What `ui.pages` says.
 * @returns `true` when it has a `*`.
 *
 * @internal
 */
export function isPattern(text: string): boolean {
    return text.includes('*');
}

/**
 * Reads a pattern.
 *
 * @param text - The pattern, such as `tests/pages/*.page.ts`.
 * @returns What it says, or `undefined` when it is not in a form that is supported.
 *
 * @internal
 */
export function parsePagePattern(text: string): IPagePattern | undefined {
    const groups = PATTERN.exec(text)?.groups;
    if (groups === undefined) {
        return undefined;
    }
    const { folder = '', deep, start = '', end = '' } = groups;
    const extension = end.slice(end.lastIndexOf('.'));
    return { text, folder, isDeep: deep !== undefined, start, end, extension };
}

/**
 * Whether a pattern takes a file with this name.
 *
 * @param pattern - The pattern.
 * @param name - The name of the file, without its folder.
 * @returns `true` when it does.
 *
 * @internal
 */
export function matchesPattern(pattern: IPagePattern, name: string): boolean {
    const { start, end } = pattern;
    return name.length >= start.length + end.length && name.startsWith(start) && name.endsWith(end);
}
