// Writes the first letter of a text as a capital.

/**
 * Writes the first letter as a capital and leaves the rest: `getUserById` becomes `GetUserById`.
 *
 * @param text - The text.
 * @returns The text with a capital.
 *
 * @internal
 */
export function capitalised(text: string): string {
    return text.charAt(0).toUpperCase() + text.slice(1);
}
