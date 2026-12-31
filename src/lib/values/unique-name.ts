// Makes a name that is not used yet.

/**
 * Adds a number to a name that is taken: `user` becomes `user2`, and then `user3`.
 *
 * @param wanted - The name it should have.
 * @param isTaken - Whether a name is used already.
 * @returns The name itself when it is free, or else the first numbered one that is.
 *
 * @internal
 */
export function uniqueName(wanted: string, isTaken: (name: string) => boolean): string {
    let name = wanted;
    for (let count = 2; isTaken(name); count += 1) {
        name = `${wanted}${String(count)}`;
    }
    return name;
}
