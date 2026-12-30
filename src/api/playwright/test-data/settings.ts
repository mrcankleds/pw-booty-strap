// Reads the values of `test-data.ts`, and skips the tests that lack one.

import { test } from '@playwright/test';
import { isRecord } from '../../../lib/values/index.ts';
import { skipTest } from '../../../lib/skip-test.ts';
import { TAGS, type TTag } from '../../../tags.ts';
import type { ITestDataFixtures } from '../../types/index.ts';
import { fieldsOf } from '../pick.ts';

/**
 * Reads a value of `test-data.ts`, which may be a function that makes it.
 *
 * @param value - The value.
 * @param fixtures - What the function receives.
 * @returns The value for this test.
 */
export async function valueOf(value: unknown, fixtures: ITestDataFixtures): Promise<unknown> {
    if (typeof value !== 'function') {
        return value;
    }
    const made: unknown = await Reflect.apply(value, undefined, [fixtures]);
    return made;
}

/**
 * Lists the tags of a generated API test.
 *
 * @param given - The `tags` in `test-data.ts`, if any.
 * @param own - The tags of this test.
 * @returns The tags, each once.
 */
export function testTags(given: unknown, own: readonly TTag[]): string[] {
    const added = Array.isArray(given) ? given.map(String) : [];
    return [...new Set([TAGS.layer.api, ...own, TAGS.generated, ...added])];
}

/**
 * Skips the running test when `test-data.ts` lists its title under `skip`.
 *
 * @param entries - What the file says about each thing that is tested.
 */
export function skipIfListed(entries: readonly unknown[]): void {
    const { title } = test.info();
    for (const entry of entries) {
        const reason = fieldsOf(fieldsOf(entry)['skip'])[title];
        if (typeof reason === 'string') {
            skipTest(reason);
        }
    }
}

/**
 * Puts the user's values over those from the schema.
 *
 * @param sample - The values from the schema.
 * @param own - The user's values.
 * @returns Both when both are objects, and otherwise the user's unless there are none. A file is one
 *   value, although it is an object.
 */
export function merge(sample: unknown, own: unknown): unknown {
    const isFile = sample instanceof Blob || own instanceof Blob;
    return !isFile && isRecord(sample) && isRecord(own) ? { ...sample, ...own } : (own ?? sample);
}

/**
 * Skips the running test because `test-data.ts` lacks something.
 *
 * @param slug - The API's slug.
 * @param endpoint - The endpoint's path.
 * @param setting - What to add for the endpoint.
 * @param reason - Why it is needed.
 */
export function skipWithout(
    slug: string,
    endpoint: string,
    setting: string,
    reason: string,
): never {
    skipTest(`${reason} Add \`'${endpoint}': { ${setting} }\` to test-data.ts of the ${slug} API.`);
}

/** The required values that a request needs from `test-data.ts`. */
export interface IRequiredValues {
    /** The API's slug. */
    readonly slug: string;
    /** The endpoint's path. */
    readonly endpoint: string;
    /** The names of the values that the schema did not give. */
    readonly missing: readonly string[];
    /** Writes the setting that would hold the values. */
    readonly settingOf: (fields: string) => string;
}

/**
 * Skips the running test when required values are still missing.
 *
 * @param required - What is required, and where to add it.
 * @param found - The values there are.
 */
export function requireValues(required: IRequiredValues, found: unknown): void {
    const { slug, endpoint, missing, settingOf } = required;
    const values = fieldsOf(found);
    const absent = missing.filter((name) => values[name] === undefined);
    if (absent.length > 0) {
        skipWithout(
            slug,
            endpoint,
            settingOf(`{ ${absent.map((name) => `${name}: …`).join(', ')} }`),
            `The schema does not say what a valid ${absent.join(' or ')} looks like.`,
        );
    }
}
