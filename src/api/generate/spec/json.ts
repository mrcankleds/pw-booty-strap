// Helpers for walking an OpenAPI document of unknown shape without casts.

import { isRecord } from '../../../lib/values/index.ts';

/**
 * A JSON object: string keys to values that must be narrowed before use.
 *
 * @internal
 */
export type TJsonObject = Record<string, unknown>;

// Re-exported so the spec modules keep one import path; the guard itself lives in `src/lib`.
export { isRecord };

/**
 * Reads a child object, or `undefined` when the key is missing or not an object.
 *
 * @param parent - The object to read from.
 * @param key - The child key.
 * @returns The child object, if there is one.
 *
 * @internal
 */
export function childRecord(parent: TJsonObject, key: string): TJsonObject | undefined {
    const child = ownValue(parent, key);
    return isRecord(child) ? child : undefined;
}

/**
 * Reads an own property by a name that a document controls, ignoring anything inherited.
 *
 * @remarks
 * `record['constructor']` and `record['__proto__']` reach `Object.prototype`, so a plain index
 * must never be used with a name that comes from an untrusted document.
 *
 * @param record - The object to read from.
 * @param key - The property name.
 * @returns The value of the own property, or `undefined` when there is none.
 *
 * @internal
 */
export function ownValue(record: TJsonObject, key: string): unknown {
    return Object.hasOwn(record, key) ? record[key] : undefined;
}

/**
 * Sets an own data property by a name that a document controls.
 *
 * @remarks
 * A plain assignment to `__proto__` replaces the prototype instead of adding an entry, so this
 * defines the property directly.
 *
 * @param record - The object to change.
 * @param key - The property name.
 * @param value - The value to store.
 *
 * @internal
 */
export function setOwn(record: TJsonObject, key: string, value: unknown): void {
    Object.defineProperty(record, key, {
        value,
        writable: true,
        enumerable: true,
        configurable: true,
    });
}

/**
 * Matches a canonical array index in a JSON pointer.
 *
 * @internal
 */
const ARRAY_INDEX = /^(?:0|[1-9]\d*)$/u;

/**
 * Resolves a local JSON pointer such as `#/components/schemas/User` against a document.
 *
 * @remarks
 * Only own properties are followed, and a `__proto__` segment never resolves, so a pointer from
 * an untrusted document cannot reach `Object.prototype`. Names such as `constructor` still
 * resolve when the document really defines them.
 *
 * @param root - The document the pointer is relative to.
 * @param pointer - The pointer, starting with `#/`.
 * @returns The value it points at, or `undefined` when it does not resolve.
 *
 * @internal
 */
export function resolvePointer(root: TJsonObject, pointer: string): unknown {
    if (!pointer.startsWith('#/')) {
        return undefined;
    }
    let current: unknown = root;
    for (const raw of pointer.slice(2).split('/')) {
        let key: string;
        try {
            key = decodeURIComponent(raw).replaceAll('~1', '/').replaceAll('~0', '~');
        } catch {
            return undefined;
        }
        if (Array.isArray(current)) {
            current = ARRAY_INDEX.test(key) ? current[Number(key)] : undefined;
        } else if (isRecord(current) && key !== '__proto__') {
            current = ownValue(current, key);
        } else {
            return undefined;
        }
    }
    return current;
}

/**
 * Follows a `$ref` once, when the node is a local reference; otherwise returns the node itself.
 *
 * @param root - The document the reference is relative to.
 * @param node - A node that may be `{ $ref: "#/..." }`.
 * @returns The referenced value, or the node.
 *
 * @internal
 */
export function followRef(root: TJsonObject, node: unknown): unknown {
    if (isRecord(node) && typeof node['$ref'] === 'string') {
        return resolvePointer(root, node['$ref']) ?? node;
    }
    return node;
}

/**
 * Finds the references to something in the same document that is not there, such as a misspelt schema.
 *
 * @param document - The whole document, before anything is bundled into it.
 * @returns Each reference once. One whose path goes through another `$ref` is left out, because it
 *   may be there after all.
 *
 * @internal
 */
export function brokenRefs(document: TJsonObject): readonly string[] {
    return [...new Set(collectRefs(document))].filter((ref) => {
        const parts = ref.split('/');
        const around = parts.map((_, index) =>
            resolvePointer(document, parts.slice(0, index + 1).join('/')),
        );
        return (
            ref.startsWith('#/') &&
            around.at(-1) === undefined &&
            !around.some((node) => isRecord(node) && typeof node['$ref'] === 'string')
        );
    });
}

/**
 * Collects the value of every `$ref`.
 *
 * @param node - Any JSON value.
 * @returns The references, in document order.
 *
 * @internal
 */
export function collectRefs(node: unknown): string[] {
    const found: string[] = [];
    const seen = new Set<object>();
    const visit = (value: unknown): void => {
        if (typeof value !== 'object' || value === null || seen.has(value)) {
            return;
        }
        seen.add(value);
        if (Array.isArray(value)) {
            value.forEach(visit);
        } else if (isRecord(value)) {
            for (const [key, child] of Object.entries(value)) {
                if (key === '$ref' && typeof child === 'string') {
                    found.push(child);
                } else {
                    visit(child);
                }
            }
        }
    };
    visit(node);
    return found;
}
