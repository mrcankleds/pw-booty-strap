// Reads the message of whatever was thrown.

/**
 * Reads the message of an error. JavaScript can throw anything, so the rest is written as text.
 *
 * @param error - What was thrown.
 * @returns The message.
 *
 * @internal
 */
export function messageOf(error: unknown): string {
    return error instanceof Error ? error.message : String(error);
}
