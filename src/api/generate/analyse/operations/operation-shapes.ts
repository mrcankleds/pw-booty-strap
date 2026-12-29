// Reads what the operations of a document send and answer: bodies, parameters and statuses.

import type { TSpecVersion } from '../../spec/detect-version.ts';
import { childRecord, followRef, isRecord, type TJsonObject } from '../../spec/json.ts';
import { forEachOperation, parametersOf } from './operations.ts';
import { scalarOf } from '../schemas.ts';

/**
 * A request or response body.
 *
 * @internal
 */
export interface IBodyShape {
    /** The media type, such as `application/json`. Swagger 2.0 leaves it to the whole document. */
    readonly type: string | undefined;
    /** The schema. */
    readonly schema: unknown;
    /** An example of the whole body, when the document has one beside the schema. */
    readonly example: unknown;
}

/**
 * A parameter of an operation.
 *
 * @internal
 */
export interface IParameterShape {
    /** Where it is sent: `path`, `query`, `header` or `cookie`. */
    readonly place: unknown;
    /** Its name. */
    readonly name: string;
    /** Whether a request must have it. */
    readonly required: boolean;
    /** Its schema. */
    readonly schema: unknown;
    /** An example of its value, when the document has one beside the schema. */
    readonly example: unknown;
}

/**
 * A body that the generated client has no way to write or read.
 */
interface IUnsupportedBody {
    /** Whether it is the body of the request or of the response. */
    readonly part: 'request' | 'response';
    /** Its media type, such as `application/xml`. */
    readonly type: string;
}

/**
 * The parts of an operation's description that decide how it can be called, filtered and tested.
 *
 * @internal
 */
export interface IOperationShape {
    /** The schema of the successful response body. */
    readonly response: unknown;
    /** The request body. */
    readonly body: IBodyShape | undefined;
    /** Every parameter, except for a body. */
    readonly parameters: readonly IParameterShape[];
    /** The statuses that the operation declares, such as `201`, `4XX` and `default`. */
    readonly statuses: readonly string[];
    /** The body that stops a test from calling the operation, if there is one. */
    readonly unsupported: IUnsupportedBody | undefined;
}

/** Matches XML media types, such as `application/xml` and `application/atom+xml`. */
const XML_TYPE = /[/+]xml\b/iu;

/** Matches an answer that is a stream: events, which do not end, or one JSON value after another. */
const STREAM_TYPE =
    /^(?:text\/event-stream|application\/(?:[\w.-]+\+)?(?:jsonl|json-seq|(?:x-)?ndjson))\b/iu;

/** Matches a media type whose whole body is one JSON value. */
const JSON_TYPE = /[/+]json(?![\w-])/iu;

/**
 * Finds the example beside a schema, whichever of the two ways it is written in.
 *
 * @param document - The whole document.
 * @param holder - The media type object or the parameter.
 * @returns The example, or `undefined` when there is none.
 */
function exampleOf(document: TJsonObject, holder: TJsonObject): unknown {
    if (holder['example'] !== undefined) {
        return holder['example'];
    }
    const named = Object.values(childRecord(holder, 'examples') ?? {})[0];
    const example = followRef(document, named);
    // OpenAPI 3.2 has `dataValue` as well.
    return isRecord(example) ? (example['value'] ?? example['dataValue']) : undefined;
}

/**
 * Picks the shape of a body: its JSON content, or else its first content.
 *
 * @param document - The whole document.
 * @param holder - The response or request body, which may be a reference.
 * @returns The body, or `undefined` when there is none.
 */
function bodyOf(document: TJsonObject, holder: unknown): IBodyShape | undefined {
    const resolved = followRef(document, holder);
    if (!isRecord(resolved)) {
        return undefined;
    }
    const content = Object.entries(childRecord(resolved, 'content') ?? {});
    const [type, media] = content.find(([name]) => JSON_TYPE.test(name)) ?? content[0] ?? [];
    if (isRecord(media)) {
        return { type, schema: media['schema'], example: exampleOf(document, media) };
    }
    // OpenAPI 2.0 puts the schema on the response or the body parameter itself.
    return resolved['schema'] === undefined
        ? undefined
        : { type: undefined, schema: resolved['schema'], example: undefined };
}

/**
 * Finds the only media type of the bodies of Swagger 2.0, which lists them apart from the schema.
 *
 * @param document - The whole document.
 * @param operation - The operation, whose own list replaces that of the document.
 * @param key - The list to read.
 * @returns An XML type when every type is XML, or else `undefined`, which is taken for JSON.
 */
function listedType(
    document: TJsonObject,
    operation: TJsonObject,
    key: 'consumes' | 'produces',
): string | undefined {
    const types: unknown = operation[key] ?? document[key];
    const names: readonly unknown[] = Array.isArray(types) ? types : [];
    const isXml = names.every((name) => typeof name === 'string' && XML_TYPE.test(name));
    return isXml && typeof names[0] === 'string' ? names[0] : undefined;
}

/**
 * Whether the generated client returns an answer the way that its schema describes it.
 *
 * @remarks
 * It returns XML as text or as a file, never as an object. It waits for the end of a stream, which may
 * not come, and reads several JSON values as one.
 *
 * @param document - The whole document.
 * @param type - The media type of the answer.
 * @param schema - Its schema.
 * @returns `false` when a test cannot read it.
 */
function isReadable(document: TJsonObject, type: string, schema: unknown): boolean {
    if (STREAM_TYPE.test(type)) {
        return false;
    }
    if (schema === undefined || !XML_TYPE.test(type)) {
        return true;
    }
    const scalar = scalarOf(document, schema);
    return scalar?.type === 'string' && (type.startsWith('text/') || scalar.format === 'binary');
}

/**
 * Finds the body that the generated client would send or read wrongly. It sends XML as JSON.
 *
 * @param document - The whole document.
 * @param request - The request body.
 * @param response - The body of the successful response.
 * @returns The body, or `undefined` when the operation can be called.
 */
function unsupportedBody(
    document: TJsonObject,
    request: IBodyShape | undefined,
    response: IBodyShape | undefined,
): IUnsupportedBody | undefined {
    if (request?.type !== undefined && XML_TYPE.test(request.type)) {
        return { part: 'request', type: request.type };
    }
    return response?.type === undefined || isReadable(document, response.type, response.schema)
        ? undefined
        : { part: 'response', type: response.type };
}

/**
 * Reads the parameters of an operation.
 *
 * @param document - The whole document.
 * @param version - The specification family. Swagger 2.0 has the schema on the parameter itself.
 * @param parameters - Those of the path, then those of the operation, which replace them by name.
 * @returns The parameters, without a body.
 */
function parameterShapes(
    document: TJsonObject,
    version: TSpecVersion,
    parameters: readonly TJsonObject[],
): readonly IParameterShape[] {
    const shapes = new Map<string, IParameterShape>();
    for (const parameter of parameters) {
        const { name, in: place } = parameter;
        if (typeof name === 'string' && place !== 'body') {
            shapes.set(`${String(place)} ${name}`, {
                place,
                name,
                required: parameter['required'] === true,
                schema: version === '2.0' ? parameter : parameter['schema'],
                example: exampleOf(document, parameter),
            });
        }
    }
    return [...shapes.values()];
}

/**
 * Reads the shape of every operation of a normalised document.
 *
 * @param document - The normalised document.
 * @param version - The specification family, which decides where schemas are declared.
 * @returns The shapes, by operation id.
 *
 * @internal
 */
export function operationShapes(
    document: TJsonObject,
    version: TSpecVersion,
): ReadonlyMap<string, IOperationShape> {
    const shapes = new Map<string, IOperationShape>();
    forEachOperation(document, (_path, _method, pathItem, operation) => {
        const responses = Object.entries(childRecord(operation, 'responses') ?? {});
        const parameters = parametersOf(document, pathItem, operation);
        const bodyParameter = parameters.find((parameter) => parameter['in'] === 'body');
        const read = (holder: unknown, key: 'consumes' | 'produces'): IBodyShape | undefined => {
            const body = bodyOf(document, holder);
            return body === undefined || version !== '2.0'
                ? body
                : { ...body, type: listedType(document, operation, key) };
        };
        const body = read(version === '2.0' ? bodyParameter : operation['requestBody'], 'consumes');
        const answers = responses
            .filter(([status]) => status.startsWith('2'))
            .sort(([left], [right]) => left.localeCompare(right))
            .map(([, response]) => read(response, 'produces'))
            .filter((answer) => answer !== undefined);
        const answer = answers.find(({ schema }) => schema !== undefined) ?? answers[0];
        shapes.set(String(operation['operationId']), {
            response: answer?.schema,
            body,
            parameters: parameterShapes(document, version, parameters),
            statuses: responses.map(([status]) => status),
            unsupported: unsupportedBody(document, body, answer),
        });
    });
    return shapes;
}
