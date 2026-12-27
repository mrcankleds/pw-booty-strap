// Reads downloaded YAML, and measures how large a YAML document really is.

import { $RefParser } from '@hey-api/json-schema-ref-parser';
import type { LoadBudget } from './budget.ts';

/**
 * Tells the parser to use its YAML reader, because the address of a schema may have no ending. It is
 * never requested: the parser gets the text as well.
 *
 * @internal
 */
const YAML_NAME = 'http://localhost/schema.yaml';

/**
 * Parses YAML text.
 *
 * @param text - The text.
 * @returns The parsed value. Aliases share one object, so check it with {@link chargeUnfolded} first.
 * @throws An `Error` when the text is not YAML, or is one plain value, as most web pages are.
 *
 * @internal
 */
export async function parseYaml(text: string): Promise<unknown> {
    const { buffer } = Uint8Array.from(new TextEncoder().encode(text));
    const { schema } = await new $RefParser().parse({
        arrayBuffer: buffer,
        pathOrUrlOrSchema: YAML_NAME,
    });
    return schema;
}

/**
 * Measures a document as if each YAML alias were written out, as the generator has to do.
 *
 * @remarks
 * Each object is measured once, so this is quick however large the answer. A few lines of aliases to
 * aliases can stand for gigabytes.
 *
 * @param document - The parsed document.
 * @returns About how many characters it has as JSON: `Infinity` when an alias is inside itself.
 */
function unfoldedSize(document: unknown): number {
    const sizes = new Map<object, number>();
    const measure = (value: unknown): number => {
        if (typeof value !== 'object' || value === null) {
            return String(value).length;
        }
        const known = sizes.get(value);
        if (known !== undefined) {
            return known;
        }
        // Whoever meets this value again before it is measured is inside it.
        sizes.set(value, Infinity);
        const names = Array.isArray(value) ? 0 : Object.keys(value).join('').length;
        const size = Object.values(value).reduce(
            (total: number, child: unknown) => total + 1 + measure(child),
            names + 2,
        );
        sizes.set(value, size);
        return size;
    };
    return measure(document);
}

/**
 * Refuses a document that is small as YAML but too large to use.
 *
 * @param document - The parsed document.
 * @param read - How many bytes the load has been charged for it already.
 * @param label - The document, for the message.
 * @param budget - The load's limits, charged with what the aliases add.
 * @throws An `Error` when an alias is inside itself, or the document or the schema is too large.
 *
 * @internal
 */
export function chargeUnfolded(
    document: unknown,
    read: number,
    label: string,
    budget: LoadBudget,
): void {
    const size = unfoldedSize(document);
    if (size === Infinity) {
        throw new Error(
            `${label} has a YAML alias inside the part that it stands for, so it never ends. Use a $ref there instead.`,
        );
    }
    if (size > budget.limits.documentBytes) {
        throw new Error(
            `${label} is over the ${String(budget.limits.documentBytes)} byte limit for schemas when its YAML aliases are written out.`,
        );
    }
    budget.charge(Math.max(0, size - read), label);
}
