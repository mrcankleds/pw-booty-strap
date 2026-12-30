// Names the property that tells the alternatives of a choice apart, and its value.

import { isRecord, type TJsonObject } from '../../../spec/json.ts';
import { allowedValues, componentNameOf, mergedSchema, targetOf } from '../../schemas.ts';
import { quote } from '../../../../../generate/index.ts';
import type { ISampleFields } from '../object-fields.ts';

/**
 * Names the property that tells alternatives apart.
 *
 * @param discriminator - The discriminator. Swagger 2.0 writes only the name.
 * @returns The name, or `undefined` without a discriminator.
 *
 * @internal
 */
export function discriminatorName(discriminator: unknown): string | undefined {
    const name = isRecord(discriminator) ? discriminator['propertyName'] : discriminator;
    return typeof name === 'string' ? name : undefined;
}

/**
 * Puts the value of the discriminator into the fields of an alternative.
 *
 * @param sample - The fields.
 * @param discriminator - The discriminator, if there is one.
 * @param alternative - The alternative, as a reference to its schema.
 * @returns The fields. The discriminator is missing when the alternative has no name.
 *
 * @internal
 */
export function labelled(
    sample: ISampleFields,
    discriminator: unknown,
    alternative: unknown,
): ISampleFields {
    const property = discriminatorName(discriminator);
    if (property === undefined) {
        return sample;
    }
    const label = discriminatorValue(discriminator, alternative);
    const fields = new Map(sample.fields);
    const missing = sample.missing.filter((field) => field !== property);
    if (label === undefined) {
        fields.delete(property);
        return { fields, missing: [...missing, property] };
    }
    return { fields: fields.set(property, quote(label)), missing };
}

/**
 * Names a schema that takes its discriminator from one that it extends. The base itself has no name
 * of its own to send, so its discriminator is missing.
 *
 * @param document - The whole document.
 * @param node - The schema of the object.
 * @param sample - Its fields.
 * @returns The fields.
 *
 * @internal
 */
export function inherited(
    document: TJsonObject,
    node: unknown,
    sample: ISampleFields,
): ISampleFields {
    const merged = mergedSchema(document, node);
    const discriminator = merged?.keywords['discriminator'];
    const property = discriminatorName(discriminator);
    if (property === undefined) {
        return sample;
    }
    // A schema that allows only one value has said which it is.
    const narrowed = mergedSchema(document, merged?.properties.get(property))?.keywords ?? {};
    return allowedValues(narrowed)?.length === 1
        ? sample
        : labelled(sample, discriminator, ownReference(document, node));
}

/**
 * Refers to a schema by its own name, unless it is the one that declares the discriminator.
 *
 * @param document - The whole document.
 * @param node - The schema.
 * @returns The reference, without a target when the schema has no name to send.
 */
function ownReference(document: TJsonObject, node: unknown): TJsonObject {
    const target = targetOf(document, node);
    const name = componentNameOf(document, target);
    return target?.['discriminator'] !== undefined || name === undefined
        ? {}
        : { $ref: `#/components/schemas/${name}` };
}

/**
 * Finds the value that tells one alternative from the others.
 *
 * @param discriminator - The discriminator.
 * @param alternative - The alternative, which must be a reference.
 * @returns The key that maps to it, or else the name of its schema.
 */
function discriminatorValue(discriminator: unknown, alternative: unknown): string | undefined {
    const reference = isRecord(alternative) ? alternative['$ref'] : undefined;
    if (typeof reference !== 'string') {
        return undefined;
    }
    const schemaName = reference.split('/').at(-1);
    const mapping = isRecord(discriminator) ? discriminator['mapping'] : undefined;
    const mapped = Object.entries(isRecord(mapping) ? mapping : {}).find(
        ([, target]) => target === reference || target === schemaName,
    );
    return mapped?.[0] ?? schemaName;
}
