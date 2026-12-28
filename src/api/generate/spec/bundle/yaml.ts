// Reads downloaded YAML, and measures how large a YAML document really is.

import { $RefParser } from '@hey-api/json-schema-ref-parser';
import { isRecord } from '../json.ts';
import type { LoadBudget } from './budget.ts';

/**
 * Tells the parser to use its YAML reader, because the address of a schema may have no ending. It is
 * never requested: the parser gets the text as well.
 *
 * @internal
 */
const YAML_NAME = 'http://localhost/schema.yaml';

/**
 * How many merge keys a warning names. A schema that uses them often has one in every operation.
 *
 * @internal
 */
const NAMED_PLACES = 3;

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

/**
 * Finds the YAML merge keys, such as `<<: *common`, which the reader leaves as they are.
 *
 * @param document - The parsed document, after {@link chargeUnfolded}: it visits each alias.
 * @returns Where they are, as JSON pointers, in document order.
 */
function mergeKeys(document: unknown): readonly string[] {
    const found: string[] = [];
    const visit = (value: unknown, place: string): void => {
        if (Array.isArray(value)) {
            value.forEach((item, index) => {
                visit(item, `${place}/${String(index)}`);
            });
        } else if (isRecord(value)) {
            for (const [key, child] of Object.entries(value)) {
                if (key === '<<' && typeof child === 'object') {
                    found.push(place);
                } else {
                    visit(child, `${place}/${key.replaceAll('~', '~0').replaceAll('/', '~1')}`);
                }
            }
        }
    };
    visit(document, '#');
    return found;
}

/**
 * Warns about YAML merge keys. They are not part of YAML 1.2, which OpenAPI uses, and merging them
 * lets a hostile schema keep the reader busy (GHSA-r3ph-w7gj-g6xm). Without a warning, what they
 * stand for would be missing and nobody would know.
 *
 * @param document - The parsed document, after {@link chargeUnfolded}.
 * @param label - The document, for the message.
 * @param warn - Receives the warning, one for the whole document.
 *
 * @internal
 */
export function warnAboutMergeKeys(
    document: unknown,
    label: string,
    warn: ((message: string) => void) | undefined,
): void {
    const places = mergeKeys(document);
    if (places.length === 0) {
        return;
    }
    const more = places.length - NAMED_PLACES;
    const named = places.slice(0, NAMED_PLACES).join(', ');
    warn?.(
        `${label} has YAML merge keys (<<), which are not supported, so what they stand for is missing at ${named}${more > 0 ? ` and ${String(more)} more` : ''}. Write it out there, or use a $ref.`,
    );
}
