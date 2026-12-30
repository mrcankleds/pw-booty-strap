// Passkeys of a login: which versions of Playwright can keep them safely.

import { createRequire } from 'node:module';
import type { BrowserContext } from '@playwright/test';
import { isRecord } from '../../lib/values/index.ts';

/** The first version 1.x that saves passkeys and does not copy a saved login into traces. */
const FIRST_MINOR = 65;

/**
 * Reads which Playwright is installed.
 *
 * @returns The version, such as `1.66.1`.
 */
function installedVersion(): string {
    const manifest: unknown = createRequire(import.meta.url)('@playwright/test/package.json');
    return String(isRecord(manifest) ? manifest['version'] : '');
}

/**
 * Whether a version of Playwright keeps passkeys, and keeps them out of traces.
 *
 * @remarks
 * Versions 1.62 to 1.64 save them too, but write the private keys into every trace.
 *
 * @param version - The version. By default, the one that is installed.
 * @returns `true` from version 1.65.
 *
 * @internal
 */
export function keepsPasskeys(version = installedVersion()): boolean {
    const [major = 0, minor = 0] = version.split('.').map(Number);
    return major > 1 || (major === 1 && minor >= FIRST_MINOR);
}

/**
 * Gives a browser context a virtual device for passkeys.
 *
 * @param context - The login's browser context.
 * @param version - The version of Playwright. By default, the one that is installed.
 * @throws Error when that version is too old.
 *
 * @internal
 */
export async function installPasskeys(context: BrowserContext, version?: string): Promise<void> {
    if (!keepsPasskeys(version)) {
        throw new Error(
            '`passkeys` in `uiLogin` needs @playwright/test 1.65 or later. Update it, or sign in another way.',
        );
    }
    await context.credentials.install();
}
