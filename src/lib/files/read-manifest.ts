// Reads a `package.json` that may be missing or broken.

import { readFileSync } from 'node:fs';
import { isRecord } from '../values/index.ts';

/**
 * Reads a `package.json`, if there is one.
 *
 * @param file - Its path.
 * @returns The parsed object, or `undefined` when it is missing or not a JSON object.
 *
 * @internal
 */
export function readManifest(file: string): Record<string, unknown> | undefined {
    try {
        const manifest: unknown = JSON.parse(readFileSync(file, 'utf8'));
        return isRecord(manifest) ? manifest : undefined;
    } catch {
        return undefined;
    }
}
