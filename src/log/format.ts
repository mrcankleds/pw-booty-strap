/**
 * Removes credentials and the query string from an http(s) URL, so that it can be logged.
 *
 * @remarks
 * Anything that is not an http(s) URL, such as a file path, is returned unchanged. The fragment
 * is dropped too, because it can carry tokens.
 *
 * @example
 * ```ts
 * safeUrl('https://user:pw@example.com/spec.json?token=abc'); // 'https://example.com/spec.json?[redacted]'
 * ```
 *
 * @param value - A URL or a file path.
 * @returns The value with the username, password, query values and fragment removed.
 *
 * @internal
 */
export function safeUrl(value: string): string {
    if (!URL.canParse(value)) {
        return value;
    }
    const url = new URL(value);
    if (url.protocol !== 'http:' && url.protocol !== 'https:') {
        return value;
    }
    const query = url.search === '' ? '' : '?[redacted]';
    return `${url.origin}${url.pathname}${query}`;
}

/**
 * Ends a message with exactly one line break.
 *
 * @param message - The message.
 * @returns The message, with a trailing newline.
 *
 * @internal
 */
export function withNewline(message: string): string {
    return message.endsWith('\n') ? message : `${message}\n`;
}

/**
 * Matches a control character other than a tab or a line break.
 *
 * @internal
 */
const CONTROL_CHARACTER = /(?![\t\n]|\r\n)\p{Cc}/gu;

/**
 * Writes control characters as visible escapes, such as `\u001b`.
 *
 * @remarks
 * Messages can quote a downloaded schema or a file name. Sent as they are, control characters in
 * those could clear the terminal, rewrite earlier lines or change its title.
 *
 * @param message - The message.
 * @returns The message, in which only tabs and line breaks still control the terminal.
 *
 * @internal
 */
export function printable(message: string): string {
    return message.replace(
        CONTROL_CHARACTER,
        (character) => `\\u${character.charCodeAt(0).toString(16).padStart(4, '0')}`,
    );
}
