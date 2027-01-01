// Removes the slashes at the end of an address or a path.

/**
 * Removes every slash at the end of a text: `https://api.example.com//` becomes
 * `https://api.example.com`.
 *
 * @remarks
 * It counts back from the end. The time that a regular expression takes for this grows with the
 * square of the number of slashes.
 *
 * @param text - An address or a path.
 * @returns The text without slashes at its end.
 *
 * @internal
 */
export function withoutTrailingSlashes(text: string): string {
    let end = text.length;
    while (text[end - 1] === '/') {
        end -= 1;
    }
    return text.slice(0, end);
}
