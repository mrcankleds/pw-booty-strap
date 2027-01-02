// Takes streams out of the answers that hey-api sees, and notes them for the typed client. The client
// of hey-api would connect again for ever after a refusal, and reads JSON Lines as one value.

import { arrayOf, capitalised, uniqueName } from '../../../../../lib/values/index.ts';
import type { TSpecVersion } from '../../../spec/detect-version.ts';
import { childRecord, followRef, isRecord, setOwn, type TJsonObject } from '../../../spec/json.ts';
import { forEachOperation, setStream } from '../../operations/index.ts';
import { SchemaReader } from '../../SchemaReader.ts';

/** Matches an answer that is a stream: events, which may not end, or one JSON value after another. */
const STREAM_TYPE =
    /^(?:text\/event-stream|application\/(?:[\w.-]+\+)?(?:jsonl|json-seq|(?:x-)?ndjson))\b/iu;

/** A stream among the answers of an operation. */
interface IFoundStream {
    /** Its media type. */
    readonly type: string;
    /** The schema of one item. */
    readonly item: unknown;
    /** Whether the operation has no other way to answer. */
    readonly isOnly: boolean;
}

/**
 * Finds what one item of a stream looks like.
 *
 * @remarks
 * `itemSchema` of OpenAPI 3.2 describes a whole event, whose `data` is text that can have a schema of
 * its own. Older documents have only `schema`, which people use for one item or for a list of them.
 *
 * @param schemas - Reads the schemas of the document.
 * @param media - The media type object.
 * @returns The schema of the data of one item.
 */
function itemOf(schemas: SchemaReader, media: TJsonObject): unknown {
    const { itemSchema, schema } = media;
    if (itemSchema === undefined) {
        return schemas.items(schema) ?? schema;
    }
    const data = schemas.properties(itemSchema).get('data');
    return isRecord(data) ? (data['contentSchema'] ?? data) : itemSchema;
}

/**
 * Takes the stream out of the answers of an OpenAPI 3 operation.
 *
 * @param document - The whole document.
 * @param responses - The responses of the operation, changed in place. A shared one is copied.
 * @returns The first stream of a successful answer, if there is one.
 */
function takeFromContent(document: TJsonObject, responses: TJsonObject): IFoundStream | undefined {
    let found: IFoundStream | undefined;
    for (const [status, holder] of Object.entries(responses)) {
        const response = followRef(document, holder);
        const content = isRecord(response)
            ? Object.entries(childRecord(response, 'content') ?? {})
            : [];
        const others = content.filter(([type]) => !STREAM_TYPE.test(type));
        const [type, media] = content.find(([name]) => STREAM_TYPE.test(name)) ?? [];
        if (!status.startsWith('2') || type === undefined || !isRecord(response)) {
            continue;
        }
        const item = isRecord(media) ? itemOf(new SchemaReader(document), media) : undefined;
        found ??= { type, item, isOnly: others.length === 0 };
        setOwn(responses, status, { ...response, content: Object.fromEntries(others) });
    }
    return found;
}

/**
 * Reads a list of media types.
 *
 * @param listed - What the document has there.
 * @returns The types.
 */
function textsOf(listed: unknown): readonly string[] {
    const types = arrayOf(listed);
    return types.filter((name) => typeof name === 'string');
}

/**
 * Takes the stream out of the answers of a Swagger 2.0 operation, which lists the media types apart
 * from the schema.
 *
 * @param document - The whole document.
 * @param operation - The operation, changed in place.
 * @param responses - Its responses, changed in place. A shared one is copied.
 * @returns The stream, if there is one.
 */
function takeFromProduces(
    document: TJsonObject,
    operation: TJsonObject,
    responses: TJsonObject,
): IFoundStream | undefined {
    const types = textsOf(operation['produces'] ?? document['produces']);
    const type = types.find((name) => STREAM_TYPE.test(name));
    const others = types.filter((name) => !STREAM_TYPE.test(name));
    const [status, holder] = Object.entries(responses).find(([name]) => name.startsWith('2')) ?? [];
    const response = followRef(document, holder);
    // A list for the whole document says what some operation answers with, not which one.
    const isOwn = operation['produces'] !== undefined || others.length === 0;
    if (type === undefined || status === undefined || !isRecord(response) || !isOwn) {
        return undefined;
    }
    const { schema, ...rest } = response;
    operation['produces'] = others;
    if (others.length === 0) {
        setOwn(responses, status, rest);
    }
    return {
        type,
        item: new SchemaReader(document).items(schema) ?? schema,
        isOnly: others.length === 0,
    };
}

/**
 * Finds the schemas that a document gives a name.
 *
 * @param document - The document, changed in place when it has none.
 * @param version - The specification family.
 * @returns The schemas by name, to add to.
 */
function namedSchemas(document: TJsonObject, version: TSpecVersion): TJsonObject {
    const [holder, key] =
        version === '2.0'
            ? [document, 'definitions']
            : [(document['components'] ??= {}), 'schemas'];
    const parent = isRecord(holder) ? holder : {};
    return childRecord(parent, key) ?? (parent[key] = {});
}

/**
 * Moves each stream out of the answers of its operation. What one item looks like becomes a named
 * schema, so that it gets a type and a check like any other.
 *
 * @param document - The document, changed in place. Its operations all have an `operationId`.
 * @param version - The specification family.
 *
 * @internal
 */
export function moveStreams(document: TJsonObject, version: TSpecVersion): void {
    forEachOperation(document, (_path, _method, _pathItem, operation) => {
        const responses = childRecord(operation, 'responses') ?? {};
        const found =
            version === '2.0'
                ? takeFromProduces(document, operation, responses)
                : takeFromContent(document, responses);
        if (found === undefined) {
            setStream(operation, undefined);
            return;
        }
        const { type, item, isOnly } = found;
        const isText = new SchemaReader(document).scalar(item)?.type === 'string';
        setStream(operation, { type, isText, isOnly, schemaName: undefined });
        if (item === undefined) {
            return;
        }
        const schemas = namedSchemas(document, version);
        const id = String(operation['operationId']);
        const wanted = `${capitalised(id)}StreamItem`;
        const schemaName = uniqueName(wanted, (name) => Object.hasOwn(schemas, name));
        setOwn(schemas, schemaName, item);
        setStream(operation, { type, isText, isOnly, schemaName });
    });
}
