// The permission bits that a test should see, which depend on the operating system.

/**
 * Translates POSIX permission bits into what `stat` reports for them on an operating system.
 *
 * @remarks
 * Windows has no such bits. Node derives them from the read-only attribute, so anything the owner
 * may write is `0o666` there and anything else is `0o444`.
 *
 * @param mode - The permission bits that the code under test asks for, such as `0o600`.
 * @param platform - The operating system, as in `process.platform`. Defaults to the current one.
 * @returns The permission bits to expect.
 *
 * @internal
 */
export function expectedMode(mode: number, platform: NodeJS.Platform = process.platform): number {
    if (platform !== 'win32') {
        return mode;
    }
    return (mode & 0o200) === 0 ? 0o444 : 0o666;
}
