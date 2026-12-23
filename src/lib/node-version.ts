// The minimum Node.js release, stated once for runtime checks and messages.

/**
 * {@link MINIMUM_NODE_VERSION} as `[major, minor]` numbers, for comparisons.
 *
 * @internal
 */
export const MINIMUM_NODE_PARTS = [22, 18] as const;

/**
 * The oldest Node.js release that the generator supports, as `major.minor`. Node 22 is the oldest
 * LTS line still supported (until April 2027), and 22.18 is its first release that strips
 * TypeScript types without a flag.
 * A test keeps it equal to `engines.node` in `package.json`.
 *
 * @public
 */
export const MINIMUM_NODE_VERSION = `${MINIMUM_NODE_PARTS[0]}.${MINIMUM_NODE_PARTS[1]}` as const;
