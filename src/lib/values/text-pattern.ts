// Turns literal text into regular expression source.

/**
 * Escapes text for use inside a regular expression.
 *
 * @param text - Literal text.
 * @returns The text with every special character escaped.
 *
 * @internal
 */
export function escapeRegExp(text: string): string {
    return text.replace(/[.*+?^${}()|[\]\\]/gu, '\\$&');
}

/**
 * Builds the source of a pattern that matches literal text whatever the whitespace between its
 * words, as Playwright's own text assertions do.
 *
 * @param text - Literal text. Whitespace around it is ignored.
 * @returns The pattern's source, not anchored.
 *
 * @internal
 */
export function spacedText(text: string): string {
    return text.trim().split(/\s+/u).map(escapeRegExp).join('\\s+');
}
