/**
 * Joins blocks of Markdown with blank lines, leaving out empty ones.
 *
 * @param blocks - Paragraphs, headings, tables and code blocks.
 * @returns One piece of Markdown.
 */
export const joinBlocks = (blocks: readonly (string | undefined)[]): string =>
    blocks.filter((block) => block !== undefined && block.trim() !== '').join('\n\n');

/**
 * Writes a heading with a fixed id.
 *
 * @param level - The heading level.
 * @param title - Plain text: never code, generics or links.
 * @param id - The id that links point to.
 * @returns The heading.
 */
export const heading = (level: number, title: string, id: string): string =>
    `${'#'.repeat(level)} ${title.replace(/[\\<>{}*_[\]]/g, '\\$&')} {#${id}}`;

/**
 * Writes a small label above part of an entry. Unlike a heading, it cannot be linked to.
 *
 * @param text - The label.
 * @returns The label in bold.
 */
export const label = (text: string): string => `**${text}**`;

/** One line of what there is to know about an entry: `Throws`, and what it throws. */
export interface IFact {
    /** What the reader looks for, such as `Parameters`. */
    readonly title: string;
    /** The Markdown beside it. A fact without any is left out. */
    readonly content: string;
}

/**
 * Writes facts as a list with the titles at the side, which takes far less height than a heading and
 * a table each.
 *
 * @param facts - The facts, in order.
 * @returns The list, or an empty string when no fact says anything.
 */
export const factList = (facts: readonly IFact[]): string =>
    definitionList(
        'facts',
        facts.map(({ title, content }) => ({ term: title, content })),
    );

/**
 * Writes names, each with what it is for beside it.
 *
 * @param rows - Each name, without code marks, and its Markdown description.
 * @returns The list, or an empty string when no name has a description.
 */
export const nameList = (
    rows: readonly { readonly name: string; readonly description: string }[],
): string =>
    rows.some(({ description }) => description !== '')
        ? definitionList(
              'names',
              // A name without a description still counts: the reader sees that it exists.
              rows.map(({ name, description }) => ({
                  term: `\`${name}\``,
                  content: description || '–',
              })),
          )
        : '';

/** Writes a list of terms. The blank lines make the site read the content as Markdown. */
const definitionList = (
    className: string,
    items: readonly { readonly term: string; readonly content: string }[],
): string => {
    const rows = items
        .filter(({ content }) => content !== '')
        .map(({ term, content }) => `<dt>${term}</dt>\n<dd>\n\n${content}\n\n</dd>`);
    return rows.length > 0 ? `<dl className="${className}">\n${rows.join('\n')}\n</dl>` : '';
};
