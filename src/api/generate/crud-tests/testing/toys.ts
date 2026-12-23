// The pieces of the small API that the tests of the generated tests describe.

import type { TPaths } from './render.ts';

/** The content of a request body or a response. */
interface IJsonContent {
    /** The schema, by media type. */
    readonly content: { readonly 'application/json': { readonly schema: unknown } };
}

/**
 * Describes a request body or a response with a JSON schema.
 *
 * @param schema - The schema.
 * @returns Its content.
 */
export function json(schema: unknown): IJsonContent {
    return { content: { 'application/json': { schema } } };
}

/**
 * Describes the response of one status.
 *
 * @param status - The status.
 * @param schema - The schema of its body, when it has one.
 * @returns The responses of an operation.
 */
export function answers(status: number, schema?: unknown): Readonly<Record<string, unknown>> {
    return {
        [status]: { description: 'ok', ...(schema === undefined ? {} : json(schema)) },
    };
}

/**
 * Describes the parameters of a path with an identifier.
 *
 * @param name - The name of the identifier.
 * @param type - Its type.
 * @returns The part of the path item.
 */
export function idIn(
    name: string,
    type = 'integer',
): { readonly parameters: readonly Readonly<Record<string, unknown>>[] } {
    return { parameters: [{ name, in: 'path', required: true, schema: { type } }] };
}

/** An object that needs a name. */
export const NAMED = {
    type: 'object',
    required: ['name'],
    properties: { name: { type: 'string' } },
};

/** An object with an identifier. */
export const TOY = {
    type: 'object',
    properties: { id: { type: 'integer' }, name: { type: 'string' } },
};

/** Toys that can be added, read and removed. */
export const TOYS: TPaths = {
    '/toys': {
        post: { operationId: 'addToy', requestBody: json(NAMED), responses: answers(201, TOY) },
    },
    '/toys/{id}': {
        ...idIn('id'),
        get: { operationId: 'getToy', responses: answers(200, TOY) },
        delete: { operationId: 'removeToy', responses: answers(204) },
    },
};
