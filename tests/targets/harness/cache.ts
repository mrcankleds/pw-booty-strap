/**
 * Download, verify and locate the pinned target files.
 *
 * Runs under plain Node 22.18+ (`node fetch.ts`), so it uses only erasable TypeScript syntax.
 * Third-party bytes are only ever hashed and written to disk here; they are never executed.
 */

import { createHash } from 'node:crypto';
import { mkdir, readFile, rename, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { ALL_TARGETS, type ITarget } from './manifest/index.ts';
import { isMissingPathError } from '../../../src/lib/files/index.ts';

/** Where verified files are cached: `node_modules/.cache/targets`, which git already ignores. */
export const CACHE_ROOT = fileURLToPath(
    new URL('../../../node_modules/.cache/targets', import.meta.url),
);

/** Serves the files of npm packages. Some of the pinned pages load their scripts from it too. */
const NPM_CDN = 'https://cdn.jsdelivr.net/npm';

const USER_AGENT = 'targets-fetch';
const DOWNLOAD_TIMEOUT_MS = 30_000;

/** The outcome of checking one file in the cache. */
type TFileState = 'valid' | 'missing' | 'corrupt';

/** What happened to one file during {@link ensureTarget}. */
export interface IFileReport {
    readonly target: string;
    readonly path: string;
    readonly action: 'cached' | 'downloaded' | 'repaired';
}

/** Returns the SHA-256 of some bytes, as lowercase hex. */
function sha256Of(bytes: Uint8Array): string {
    return createHash('sha256').update(bytes).digest('hex');
}

/**
 * Rejects manifest paths that could escape their folder.
 *
 * @throws An `Error` for absolute paths, empty segments, `.` and `..`.
 */
function assertSafeRelativePath(relative: string): void {
    const segments = relative.split('/');
    const unsafe =
        relative.startsWith('/') ||
        relative.includes('\\') ||
        segments.some((segment) => segment === '' || segment === '.' || segment === '..');
    if (unsafe) {
        throw new Error(`Unsafe path in the targets manifest: ${JSON.stringify(relative)}`);
    }
}

/** The folder holding one target's files: `<cache>/<name>/<revision>`. */
function targetDirectory(target: ITarget, cacheRoot = CACHE_ROOT): string {
    return path.join(cacheRoot, target.name, target.revision);
}

/** The absolute cache path of one manifest file. */
export function cachedFilePath(target: ITarget, file: string, cacheRoot = CACHE_ROOT): string {
    assertSafeRelativePath(file);
    return path.join(targetDirectory(target, cacheRoot), ...file.split('/'));
}

/** The URL that a file is downloaded from, at the pinned commit or version. */
export function sourceUrl(target: ITarget, file: string): string {
    assertSafeRelativePath(file);
    const encoded = file.split('/').map(encodeURIComponent).join('/');
    return target.host === 'npm'
        ? `${NPM_CDN}/${target.source}@${target.revision}/${encoded}`
        : `https://raw.githubusercontent.com/${target.source}/${target.revision}/${encoded}`;
}

/** Checks one file in the cache against its pinned hash. */
async function checkFile(
    target: ITarget,
    file: string,
    sha256: string,
    cacheRoot = CACHE_ROOT,
): Promise<TFileState> {
    let bytes: Buffer;
    try {
        bytes = await readFile(cachedFilePath(target, file, cacheRoot));
    } catch (error: unknown) {
        if (isMissingPathError(error)) {
            return 'missing';
        }
        throw error;
    }
    return sha256Of(bytes) === sha256 ? 'valid' : 'corrupt';
}

/** Writes bytes next to their destination and renames them into place. */
async function writeAtomically(destination: string, bytes: Uint8Array): Promise<void> {
    await mkdir(path.dirname(destination), { recursive: true });
    const temporary = `${destination}.${String(process.pid)}.tmp`;
    try {
        await writeFile(temporary, bytes);
        await rename(temporary, destination);
    } finally {
        await rm(temporary, { force: true });
    }
}

/**
 * Downloads one file and verifies its hash before anything is written.
 *
 * @throws An `Error` on a non-200 response, a redirect, or a hash mismatch.
 */
async function download(target: ITarget, file: string, sha256: string): Promise<Uint8Array> {
    const url = sourceUrl(target, file);
    const response = await fetch(url, {
        headers: { 'User-Agent': USER_AGENT },
        redirect: 'error',
        signal: AbortSignal.timeout(DOWNLOAD_TIMEOUT_MS),
    });
    if (!response.ok) {
        throw new Error(`Download failed: ${url} responded ${String(response.status)}`);
    }
    const bytes = new Uint8Array(await response.arrayBuffer());
    const actual = sha256Of(bytes);
    if (actual !== sha256) {
        throw new Error(
            `HASH MISMATCH for ${target.name}:${file}\n  expected ${sha256}\n  received ${actual}\n` +
                `  from ${url}\nThe upstream bytes differ from the pin. Nothing was written.`,
        );
    }
    return bytes;
}

/**
 * Makes sure every file of a target is cached and valid, downloading only what is missing or
 * corrupt. Skips the network completely when the cache is already valid.
 *
 * @returns One report per file.
 * @throws An `Error` if a download fails or does not match its pin.
 */
export async function ensureTarget(
    target: ITarget,
    cacheRoot = CACHE_ROOT,
): Promise<IFileReport[]> {
    const reports: IFileReport[] = [];
    for (const [file, sha256] of Object.entries(target.files)) {
        const state = await checkFile(target, file, sha256, cacheRoot);
        if (state === 'valid') {
            reports.push({ target: target.name, path: file, action: 'cached' });
            continue;
        }
        const bytes = await download(target, file, sha256);
        await writeAtomically(cachedFilePath(target, file, cacheRoot), bytes);
        reports.push({
            target: target.name,
            path: file,
            action: state === 'corrupt' ? 'repaired' : 'downloaded',
        });
    }
    return reports;
}

/**
 * Verifies the cache without touching the network.
 *
 * @returns One line per problem; empty when every file is present and matches its pin.
 */
export async function verifyCache(
    targets: readonly ITarget[] = ALL_TARGETS,
    cacheRoot = CACHE_ROOT,
): Promise<string[]> {
    const problems: string[] = [];
    for (const target of targets) {
        for (const [file, sha256] of Object.entries(target.files)) {
            const state = await checkFile(target, file, sha256, cacheRoot);
            if (state !== 'valid') {
                problems.push(`${state.toUpperCase()}: ${target.name}:${file}`);
            }
        }
    }
    return problems;
}
