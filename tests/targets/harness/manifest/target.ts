/** One file of a target: its path in the repository or package and the expected SHA-256 (hex). */
export interface ITargetFile {
    readonly path: string;
    readonly sha256: string;
}

/** A pinned repository or npm package, and the files taken from it. */
export interface ITarget {
    /** Short name; the first URL segment the static server uses and the cache folder name. */
    readonly name: string;
    /** Where the files come from. */
    readonly host: 'github' | 'npm';
    /** `owner/repo` on GitHub, or the name of an npm package. */
    readonly source: string;
    /** The full commit SHA, or the exact version of the package. */
    readonly revision: string;
    /** SPDX identifier of the licence. */
    readonly licence: string;
    /** The licence file, or `package.json` if the package has none. Always also listed in `files`. */
    readonly licencePath: string;
    /** Every file the suite needs, including the licence file. */
    readonly files: readonly ITargetFile[];
}

/** The SHA-256 of each file, by its path. */
type THashes = Readonly<Record<string, string>>;

/** What an npm package may say when it differs from most: MIT, with a `LICENSE` file. */
type TNpmDetails = Partial<Pick<ITarget, 'licence' | 'licencePath' | 'name'>>;

/**
 * Pins an npm package.
 *
 * @param source - The name of the package, which is also the short name unless `details` has one.
 * @param revision - The exact version.
 * @param files - The SHA-256 of each file, by its path in the package. Include the licence file.
 * @param details - What differs from an MIT package with a `LICENSE` file.
 * @returns The target.
 */
export function npmTarget(
    source: string,
    revision: string,
    files: THashes,
    details: TNpmDetails = {},
): ITarget {
    return {
        name: source,
        host: 'npm',
        source,
        revision,
        licence: 'MIT',
        licencePath: 'LICENSE',
        ...details,
        files: Object.entries(files).map(([path, sha256]) => ({ path, sha256 })),
    };
}

/**
 * Writes out the paths of files that differ only in one word, as in a package split into many.
 *
 * @param hashes - The SHA-256 of each file, by that word.
 * @param pathOf - Makes the path from the word.
 * @returns The files, for {@link npmTarget}.
 */
export function filesAt(hashes: THashes, pathOf: (word: string) => string): THashes {
    return Object.fromEntries(
        Object.entries(hashes).map(([word, sha256]) => [pathOf(word), sha256]),
    );
}
