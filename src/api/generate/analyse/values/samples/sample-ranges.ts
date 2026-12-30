// Reads the limits of a schema, and makes numbers within them.

import type { TJsonObject } from '../../../spec/json.ts';

/**
 * Reads a numeric keyword.
 *
 * @param keywords - The keywords of a schema.
 * @param name - The keyword, such as `minLength`.
 * @returns The number, or `undefined`.
 *
 * @internal
 */
export function limitOf(keywords: TJsonObject, name: string): number | undefined {
    const value = keywords[name];
    return typeof value === 'number' ? value : undefined;
}

/**
 * The range of a number.
 *
 * @internal
 */
export interface INumberRange {
    /** The smallest value, if there is one. */
    readonly low: number | undefined;
    /** The largest value, if there is one. */
    readonly high: number | undefined;
    /** The distance between two values. */
    readonly step: number;
}

/**
 * Reads the range of a number, in either of the two ways that an open end is written.
 *
 * @param keywords - The keywords of the schema.
 * @returns The range.
 *
 * @internal
 */
export function rangeOf(keywords: TJsonObject): INumberRange {
    const multiple = limitOf(keywords, 'multipleOf') ?? 0;
    const step = multiple > 0 ? multiple : 1;
    const end = (
        closed: 'maximum' | 'minimum',
        open: 'exclusiveMaximum' | 'exclusiveMinimum',
        inward: number,
    ): number | undefined => {
        const limit = limitOf(keywords, closed);
        const exclusive = keywords[open] === true ? limit : limitOf(keywords, open);
        return exclusive === undefined ? limit : exclusive + inward;
    };
    return {
        low: end('minimum', 'exclusiveMinimum', step),
        high: end('maximum', 'exclusiveMaximum', -step),
        step,
    };
}

/**
 * Makes a number within the limits: 1 when that is allowed.
 *
 * @param keywords - The keywords of the schema.
 * @param variant - How many steps to go on from the first value.
 * @returns The number, or `undefined` when the limits leave none.
 *
 * @internal
 */
export function numberOf(keywords: TJsonObject, variant: number): number | undefined {
    const { low = -Infinity, high = Infinity, step } = rangeOf(keywords);
    const first = Math.ceil(Math.min(Math.max(1, low), high) / step);
    const candidates = [first + variant, first - variant, first, first - 1].map((count) =>
        Number((count * step).toPrecision(15)),
    );
    return candidates.find((value) => value >= low && value <= high);
}
