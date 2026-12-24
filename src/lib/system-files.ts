// The files that an operating system adds to folders, which say nothing about who owns one.

/** The files that a folder window adds by itself. */
const SYSTEM_FILES: ReadonlySet<string> = new Set(['.DS_Store', 'Thumbs.db', 'desktop.ini']);

/**
 * Whether a file was added by the operating system. macOS also writes a `._` companion beside
 * each file on volumes such as FAT and exFAT.
 *
 * @param name - The file name.
 * @returns `true` for such a file.
 *
 * @internal
 */
export function isSystemFile(name: string): boolean {
    return SYSTEM_FILES.has(name) || name.startsWith('._');
}
