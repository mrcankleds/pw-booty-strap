// Merges the documents of a schema list into one.

import { detectSpecVersion } from './detect-version.ts';
import { childRecord, setOwn, type TJsonObject } from './json.ts';

/**
 * The top-level maps whose entries are merged by name. All but `paths` are Swagger 2.0's.
 *
 * @internal
 */
const MERGED_SECTIONS = [
    'paths',
    'definitions',
    'parameters',
    'responses',
    'securityDefinitions',
] as const;

/**
 * The maps inside `components` whose entries are merged by name.
 *
 * @internal
 */
const MERGED_COMPONENTS = [
    'schemas',
    'responses',
    'parameters',
    'requestBodies',
    'headers',
    'securitySchemes',
    'examples',
    'links',
    'callbacks',
    'pathItems',
    'mediaTypes',
] as const;

/**
 * Copies the entries of `source` into `target`, refusing to replace one that exists.
 *
 * @param target - The map to extend.
 * @param source - The map to copy from.
 * @param where - Where the map lives, for the error message.
 * @param file - The file `source` came from, for the error message.
 * @throws An `Error` when an entry exists in both.
 */
function mergeMap(target: TJsonObject, source: TJsonObject, where: string, file: string): void {
    for (const [name, value] of Object.entries(source)) {
        if (Object.hasOwn(target, name)) {
            throw new Error(`${where} "${name}" is defined twice; the second one is in ${file}.`);
        }
        setOwn(target, name, value);
    }
}

/**
 * Reads a child object, creating an empty one when it is missing.
 *
 * @param parent - The object that holds the child.
 * @param key - The child key.
 * @returns The child object.
 */
function ensureRecord(parent: TJsonObject, key: string): TJsonObject {
    const existing = childRecord(parent, key);
    if (existing) {
        return existing;
    }
    const created: TJsonObject = {};
    setOwn(parent, key, created);
    return created;
}

/**
 * Merges several documents into one. The first is the base: its `info`, servers and root-level
 * security win. Paths and component entries of the others are added to it.
 *
 * @param documents - Bundled documents of the same specification family.
 * @param files - Where each document came from, for error messages.
 * @returns The merged document; the single document itself when there is only one.
 * @throws An `Error` when the documents are of different families or define the same entry twice.
 *
 * @internal
 */
export function mergeSpecs(
    documents: readonly TJsonObject[],
    files: readonly string[],
): TJsonObject {
    const [base, ...others] = documents;
    if (base === undefined) {
        throw new Error('No schema files were given.');
    }
    const merged = structuredClone(base);
    const version = detectSpecVersion(merged);
    others.forEach((document, index) => {
        const file = files[index + 1] ?? 'a later file';
        if (detectSpecVersion(document) !== version) {
            throw new Error(
                `${file} is not the same OpenAPI version as ${files[0] ?? 'the first file'}.`,
            );
        }
        for (const section of MERGED_SECTIONS) {
            const source = childRecord(document, section);
            if (source) {
                mergeMap(ensureRecord(merged, section), source, section, file);
            }
        }
        const components = childRecord(document, 'components');
        for (const name of MERGED_COMPONENTS) {
            const source = components && childRecord(components, name);
            if (source) {
                const target = ensureRecord(ensureRecord(merged, 'components'), name);
                mergeMap(target, source, `components.${name}`, file);
            }
        }
    });
    return merged;
}
