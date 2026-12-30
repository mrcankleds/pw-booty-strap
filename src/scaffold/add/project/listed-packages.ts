// Compares what a project's `package.json` lists with what an addition needs.

import { isRecord } from '../../../lib/values/index.ts';
import type { IAdditionPlan } from '../add.ts';

/**
 * A package that a project lists at a version that does not work.
 *
 * @internal
 */
export interface IOutdatedPackage {
    /** The package's name. */
    readonly name: string;
    /** The version or range in the project's `package.json`. */
    readonly listed: string;
    /** The version or range that the layers need. */
    readonly needed: string;
}

/**
 * Reads the string entries of one object field of a `package.json`.
 *
 * @param manifest - The parsed manifest.
 * @param field - The field, such as `"scripts"`.
 * @returns Its names and values, or none if the field is missing.
 *
 * @internal
 */
export function entriesOf(manifest: unknown, field: string): [string, string][] {
    const value = isRecord(manifest) ? manifest[field] : undefined;
    return isRecord(value)
        ? Object.entries(value).flatMap(([name, text]): [string, string][] =>
              typeof text === 'string' ? [[name, text]] : [],
          )
        : [];
}

/**
 * Reads the lowest version that a simple range allows.
 *
 * @param range - A version, optionally after `^`, `~` or `=`, such as `"^1.66.1"`.
 * @returns Its major, minor and patch numbers, or `undefined` for anything else, such as a tag,
 * `workspace:*` or a prerelease.
 *
 * @internal
 */
export function lowestVersion(range: string): readonly number[] | undefined {
    const parts = /^[\^~=]?\s*(\d+)(?:\.(\d+))?(?:\.(\d+))?$/u.exec(range.trim())?.slice(1);
    return parts?.map((part: string | undefined) => Number(part ?? 0));
}

/**
 * Tells whether a listed version is one that this package does not support.
 *
 * @param listed - The version or range in the project's `package.json`.
 * @param needed - The version or range that the layers need.
 * @returns `true` when it starts below the needed range, or when an exact prerelease is needed
 * and another version is listed. `false` when the listed text cannot be judged.
 */
function isUnsupported(listed: string, needed: string): boolean {
    const have = lowestVersion(listed);
    if (have === undefined) {
        // Another prerelease of a package that is needed at exactly one.
        return (
            lowestVersion(needed) === undefined && /^[\^~=]?\d/u.test(listed) && listed !== needed
        );
    }
    const need = lowestVersion(needed);
    if (need === undefined) {
        return true;
    }
    const index = need.findIndex((part, at) => part !== have[at]);
    return index !== -1 && (have[index] ?? 0) < (need[index] ?? 0);
}

/**
 * Reads the packages that a project lists.
 *
 * @param manifest - The project's parsed `package.json`.
 * @returns Each package's version or range, by name.
 *
 * @internal
 */
export const listedPackages = (manifest: unknown): ReadonlyMap<string, string> =>
    new Map(['dependencies', 'devDependencies'].flatMap((field) => entriesOf(manifest, field)));

/**
 * Compares the packages that an addition needs with those that a project lists.
 *
 * @param needed - Each package's name and version or range.
 * @param manifest - The project's parsed `package.json`.
 * @param lowest - The lowest version of the packages that also work below the needed range.
 * @returns The packages to install, and those of them that are listed at a version that does not work.
 *
 * @internal
 */
export function comparePackages(
    needed: readonly (readonly [name: string, range: string])[],
    manifest: unknown,
    lowest: ReadonlyMap<string, string> = new Map(),
): Pick<IAdditionPlan, 'dependencies' | 'outdated'> {
    const listed = listedPackages(manifest);
    const outdated = needed.flatMap(([name, range]): IOutdatedPackage[] => {
        const current = listed.get(name);
        return current !== undefined && isUnsupported(current, lowest.get(name) ?? range)
            ? [{ name, listed: current, needed: range }]
            : [];
    });
    return {
        dependencies: needed.filter(
            ([name]) => !listed.has(name) || outdated.some((entry) => entry.name === name),
        ),
        outdated,
    };
}

/**
 * Compares the packages that the layers need with those that a project lists.
 *
 * @param starter - The `package.json` of a new project with the layers.
 * @param manifest - The project's parsed `package.json`.
 * @returns The packages to install, and those of them that are listed at an unsupported version.
 *
 * @internal
 */
export function packagesFor(
    starter: unknown,
    manifest: unknown,
): Pick<IAdditionPlan, 'dependencies' | 'outdated'> {
    return comparePackages(
        // Playwright runs `.ts` files without TypeScript.
        entriesOf(starter, 'devDependencies').filter(([name]) => name !== 'typescript'),
        manifest,
        // Any release of the Node types will do.
        new Map([['@types/node', '0']]),
    );
}
