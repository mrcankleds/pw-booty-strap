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
    `${'#'.repeat(level)} ${title.replace(/[<>{}*_[\]]/g, '\\$&')} {#${id}}`;

/**
 * Writes a small label above part of an entry. Unlike a heading, it cannot be linked to.
 *
 * @param text - The label.
 * @returns The label in bold.
 */
export const label = (text: string): string => `**${text}**`;

/**
 * Writes a table of names and descriptions.
 *
 * @param rows - Each name, without code marks, and its Markdown description.
 * @returns The table, or an empty string without rows.
 */
export const descriptionTable = (
    rows: readonly { readonly name: string; readonly description: string }[],
): string =>
    rows.length === 0
        ? ''
        : [
              '| Name | Description |',
              '| --- | --- |',
              ...rows.map(({ name, description }) => `| \`${name}\` | ${toCell(description)} |`),
          ].join('\n');

/** Puts Markdown on one line, so that it fits in a table cell. */
const toCell = (markdown: string): string =>
    markdown
        .trim()
        .replace(/\|/g, '\\|')
        .replace(/\n{2,}/g, '<br /><br />')
        .replace(/\s*\n\s*/g, ' ');
