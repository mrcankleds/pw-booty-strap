// Finds the linter that a project already has, so that it never gets a second one.

import { existsSync } from 'node:fs';
import path from 'node:path';
import { readIfPresent } from '../../lib/files/index.ts';

/** The names that ESLint reads its config from. */
export const ESLINT_CONFIG_NAMES = ['js', 'mjs', 'cjs', 'ts', 'mts', 'cts'].map(
    (extension) => `eslint.config.${extension}`,
);

/** The names of ESLint's older config, which ESLint 10 does not read. */
const OLD_ESLINT_NAMES = ['', '.js', '.cjs', '.yaml', '.yml', '.json'].map(
    (extension) => `.eslintrc${extension}`,
);

/** The names of Biome's config. */
const BIOME_NAMES = ['biome.json', 'biome.jsonc', '.biome.json', '.biome.jsonc'] as const;

/** The names of Oxlint's config. */
const OXLINT_NAMES = ['.oxlintrc.json', '.oxlintrc.jsonc', 'oxlint.config.ts'] as const;

/** The setting that leaves Biome as a formatter only. */
const BIOME_LINTER_OFF = /"linter"\s*:\s*\{[^{}]*"enabled"\s*:\s*false/u;

/** ESLint's older config inside a `package.json`. */
const MANIFEST_CONFIG = /"eslintConfig"\s*:/u;

/**
 * A linter that a project already has.
 *
 * @internal
 */
export interface ILinter {
    /** Which one. `old-eslint` is ESLint with a config that version 10 does not read. */
    readonly kind: 'eslint' | 'old-eslint' | 'biome' | 'oxlint';
    /** The absolute path of its config. */
    readonly file: string;
    /** The text of that config. */
    readonly text: string;
}

/** A kind of config, with the names it can have and what its text must show. */
interface ILinterConfig {
    /** The linter. */
    readonly kind: ILinter['kind'];
    /** The names of its config. */
    readonly names: readonly string[];
    /** Tells whether the text sets up a linter. Without this, any text does. */
    readonly isLinter?: (text: string) => boolean;
}

/** Every config to look for. In one folder, the first that is found counts. */
const CONFIGS: readonly ILinterConfig[] = [
    { kind: 'eslint', names: ESLINT_CONFIG_NAMES },
    { kind: 'biome', names: BIOME_NAMES, isLinter: (text) => !BIOME_LINTER_OFF.test(text) },
    { kind: 'oxlint', names: OXLINT_NAMES },
    { kind: 'old-eslint', names: OLD_ESLINT_NAMES },
    {
        kind: 'old-eslint',
        names: ['package.json'],
        isLinter: (text) => MANIFEST_CONFIG.test(text),
    },
];

/**
 * Finds the linter of a project, in its folder or above it as in a monorepo.
 *
 * @param folder - The absolute folder to start in.
 * @returns The nearest one, or `undefined` if there is none up to the root of the Git repository, or of
 * the disk without one.
 * @throws Any file system error other than "not found".
 *
 * @internal
 */
export async function findLinter(folder: string): Promise<ILinter | undefined> {
    for (const { kind, names, isLinter } of CONFIGS) {
        for (const name of names) {
            const file = path.join(folder, name);
            const text = await readIfPresent(file);
            if (text !== undefined && isLinter?.(text) !== false) {
                return { kind, file, text };
            }
        }
    }
    const parent = path.dirname(folder);
    return parent === folder || existsSync(path.join(folder, '.git'))
        ? undefined
        : findLinter(parent);
}
