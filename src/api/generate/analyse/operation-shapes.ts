// Reads what the operations of a document send and answer: bodies, parameters and statuses.

import type { TSpecVersion } from '../spec/detect-version.ts';
import { childRecord, followRef, isRecord, type TJsonObject } from '../spec/json.ts';
import { forEachOperation, parametersOf } from './operations.ts';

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
}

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
    return isRecord(example) ? example['value'] : undefined;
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
    const [type, media] = content.find(([name]) => /[/+]json\b/iu.test(name)) ?? content[0] ?? [];
    if (isRecord(media)) {
        return { type, schema: media['schema'], example: exampleOf(document, media) };
    }
    // OpenAPI 2.0 puts the schema on the response or the body parameter itself.
    return resolved['schema'] === undefined
        ? undefined
        : { type: undefined, schema: resolved['schema'], example: undefined };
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
        shapes.set(String(operation['operationId']), {
            response: responses
                .filter(([status]) => status.startsWith('2'))
                .sort(([left], [right]) => left.localeCompare(right))
                .map(([, response]) => bodyOf(document, response)?.schema)
                .find((schema) => schema !== undefined),
            body: bodyOf(document, version === '2.0' ? bodyParameter : operation['requestBody']),
            parameters: parameterShapes(document, version, parameters),
            statuses: responses.map(([status]) => status),
        });
    });
    return shapes;
}
