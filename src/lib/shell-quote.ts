// Quotes values for the commands that the CLI prints for the user to run.

/**
 * Quotes a value for safe use as one word in the user's shell.
 *
 * @remarks
 * Plain words are returned unchanged. On Windows anything else is wrapped in double quotes, which
 * both `cmd` and PowerShell accept; a Windows path cannot contain a double quote itself. Inside
 * them `cmd` still expands `%NAME%`, and PowerShell still expands `$` and backticks, because no
 * quoting is literal in both. Elsewhere it is wrapped in single quotes, with each embedded single
 * quote written as `'\''`, so spaces, `$` and backticks stay literal.
 *
 * @param value - The text to quote.
 * @param platform - The operating system, as in `process.platform`. Defaults to the current one.
 * @returns A shell-safe word.
 *
 * @internal
 */
export function shellQuote(value: string, platform: NodeJS.Platform = process.platform): string {
    if (/^[\w@%+=:,./-]+$/.test(value)) {
        return value;
    }
    return platform === 'win32' ? `"${value}"` : `'${value.replaceAll("'", `'\\''`)}'`;
}
