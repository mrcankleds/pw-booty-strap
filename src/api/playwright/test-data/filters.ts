// Compares what a list gives with the value that it was asked for.

import { skipTest } from '../../../lib/skip-test.ts';
import { fieldsOf } from '../pick.ts';

/**
 * Text that a list was searched for.
 *
 * @public
 */
export interface ISearchedText {
    /** The text. A record matches when its value contains it, in capitals or not. */
    readonly containing: string;
}

/** The field that a list is filtered by. */
export interface IFilteredField {
    /** The endpoint's path. */
    readonly endpoint: string;
    /** The name of the field, which the query parameter has too. */
    readonly field: string;
}

/**
 * Takes a record's value to filter by. The test is skipped when the list could not show a difference.
 *
 * @param filtered - The field.
 * @param record - The record.
 * @param items - The records in the list without the filter.
 * @returns The value, which at least one other record does not have.
 */
export function filterValue(
    filtered: IFilteredField,
    record: unknown,
    items: readonly unknown[],
): unknown {
    const { endpoint, field } = filtered;
    const value = fieldsOf(record)[field];
    if (value === undefined || value === null || value === '') {
        skipTest(`The record has no \`${field}\`, so there is nothing to filter ${endpoint} by.`);
    }
    const others = items.map((item) => fieldsOf(item)[field]);
    if (!others.some((other) => other !== undefined && other !== value)) {
        skipTest(
            `GET ${endpoint} shows no record with another \`${field}\`, so this test cannot tell whether the filter leaves any out. Add one, or let \`post\` in test-data.ts be a function that gives each record its own.`,
        );
    }
    return value;
}

/**
 * Lists the values that a field has in a list, each once.
 *
 * @param field - The name of the field.
 * @param items - The records in the list.
 * @param text - What was searched for, when a value that only contains it is right too.
 * @returns The values. One that contains the text, in capitals or not, is given as that text.
 */
export function listedValues(
    field: string,
    items: readonly unknown[],
    text: string | undefined,
): readonly unknown[] {
    const values = items.map((item) => {
        const value = fieldsOf(item)[field];
        const isMatch =
            text !== undefined &&
            typeof value === 'string' &&
            value.toLowerCase().includes(text.toLowerCase());
        return isMatch ? text : value;
    });
    return [...new Set(values)];
}
