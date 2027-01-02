// Writes values as TypeScript source text: names, quoted literals and keys, shared by every
// renderer of the generated files.

import { capitalised } from '../../../lib/values/index.ts';
import { splitWords } from '../analyse/normalise/index.ts';
import { quote, testFileHeader } from '../../../generate/index.ts';

/**
 * Renders the lines that every generated test file of an API starts with.
 *
 * @param testDataPath - Where users find the file with their values, relative to the project.
 * @returns The lines.
 *
 * @internal
 */
export function apiTestHeader(testDataPath: string): readonly string[] {
    return testFileHeader('generate-api', `Change values in ${testDataPath}.`);
}

/**
 * Makes a function that names one kind of generated type or schema after an operation.
 *
 * @param prefix - `T` for a type, `z` for a Zod schema.
 * @param suffix - What the name describes, such as `Request`.
 * @returns A function from an operation id to the name.
 */
function operationName(prefix: 'T' | 'z', suffix: string): (id: string) => string {
    return (id) => `${prefix}${capitalised(id)}${suffix}`;
}

/**
 * Names the generated code after an operation id. hey-api is given these functions, and
 * {@link operationTypeNames} calls them too, so the two sides cannot come to differ.
 *
 * @internal
 */
export const OPERATION_NAMES = {
    /** The request type, such as `TGetUserByIdRequest`. */
    request: operationName('T', 'Request'),
    /** The successful response type, such as `TGetUserByIdResponse`. */
    response: operationName('T', 'Response'),
    /** The successful responses by status, such as `TGetUserByIdResponses`. */
    responses: operationName('T', 'Responses'),
    /** The error type, such as `TGetUserByIdError`. */
    error: operationName('T', 'Error'),
    /** The errors by status, such as `TGetUserByIdErrors`. */
    errors: operationName('T', 'Errors'),
    /** The Zod response schema, such as `zGetUserByIdResponse`. */
    responseSchema: operationName('z', 'Response'),
} as const;

/**
 * The names hey-api gives the types and the response schema of one operation.
 *
 * @internal
 */
export interface IOperationTypeNames {
    /** The request type, such as `TGetUserByIdRequest`. hey-api always exports it. */
    readonly request: string;
    /** The response type, such as `TGetUserByIdResponse`, which hey-api may not export. */
    readonly response: string;
    /** The zod response schema, such as `zGetUserByIdResponse`, which hey-api may not export. */
    readonly responseSchema: string;
}

/**
 * Finds the export behind a name that hey-api numbered because a component already had it.
 *
 * @remarks
 * Components are emitted first, so when a schema is called `UpdateArticleRequest` the request type
 * of `updateArticle` becomes `TUpdateArticleRequest2`: the last of the numbered names is the
 * operation's.
 *
 * @param name - The name without a number.
 * @param exported - The names hey-api exports.
 * @returns The last name in the sequence that is exported, or the name itself.
 */
function lastNumbered(name: string, exported: ReadonlySet<string>): string {
    let found = name;
    for (let count = 2; exported.has(`${name}${String(count)}`); count += 1) {
        found = `${name}${String(count)}`;
    }
    return found;
}

/**
 * Names the types and response schema that hey-api generates for one operation: those of
 * {@link OPERATION_NAMES}, with the number hey-api adds when a component already has the name.
 *
 * @example
 * ```ts
 * operationTypeNames('getUserById', exported).response; // 'TGetUserByIdResponse'
 * ```
 *
 * @param id - The operation id.
 * @param exported - The names hey-api exports.
 * @returns The request type, response type and response schema names.
 *
 * @internal
 */
export function operationTypeNames(id: string, exported: ReadonlySet<string>): IOperationTypeNames {
    return {
        request: lastNumbered(OPERATION_NAMES.request(id), exported),
        response: lastNumbered(OPERATION_NAMES.response(id), exported),
        responseSchema: lastNumbered(OPERATION_NAMES.responseSchema(id), exported),
    };
}

/**
 * Turns a camelCase name into UPPER_SNAKE_CASE: `billingV2` becomes `BILLING_V2`.
 *
 * @param text - The name.
 * @returns The constant-style name.
 *
 * @internal
 */
export function upperSnake(text: string): string {
    return splitWords(text).join('_').toUpperCase();
}

/**
 * Names the exported definition of an API: `billingV2` becomes `BILLING_V2_API`.
 *
 * @param slug - The API's slug.
 * @returns The constant name.
 *
 * @internal
 */
export function apiConstantOf(slug: string): string {
    return `${upperSnake(slug)}_API`;
}

/**
 * Writes the scheme names of an operation as a type: `never`, `"A"` or `"A" | "B"`.
 *
 * @param names - The scheme names.
 * @returns The type as source text.
 *
 * @internal
 */
export function unionOf(names: readonly string[]): string {
    return names.length === 0 ? 'never' : names.map((name) => quote(name)).join(' | ');
}
