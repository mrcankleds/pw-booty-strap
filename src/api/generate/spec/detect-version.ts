// Recognises the supported OpenAPI/Swagger versions and rejects everything else clearly.

import * as z from 'zod';
import { isRecord, type TJsonObject } from './json.ts';

/**
 * The supported specification families: Swagger 2.0 and OpenAPI 3.0.x / 3.1.x.
 *
 * @public
 */
export type TSpecVersion = '2.0' | '3.0' | '3.1';

/**
 * The top-level shape every supported document must have.
 *
 * @internal
 */
const DOCUMENT_SHAPE_SCHEMA = z.looseObject({
    info: z.looseObject({ title: z.string(), version: z.string() }),
    paths: z.record(z.string(), z.unknown()),
});

/**
 * Works out which specification a document follows and checks its top-level shape.
 *
 * @param document - The parsed document.
 * @returns The specification family.
 * @throws An `Error` saying what is wrong when the document is unsupported or malformed.
 *
 * @public
 */
export function detectSpecVersion(document: unknown): TSpecVersion {
    if (!isRecord(document)) {
        throw new Error('The schema is not an object. Expected an OpenAPI or Swagger document.');
    }
    const version = versionOf(document);
    const shape = DOCUMENT_SHAPE_SCHEMA.safeParse(document);
    if (!shape.success) {
        throw new Error(
            `The ${version} document is malformed (it needs "info" and "paths"):\n${z.prettifyError(shape.error)}`,
            { cause: shape.error },
        );
    }
    return version;
}

/**
 * Reads the version marker of a document.
 *
 * @param document - The parsed document.
 * @returns The specification family.
 * @throws An `Error` when the marker is missing or names an unsupported specification.
 */
function versionOf(document: TJsonObject): TSpecVersion {
    if ('asyncapi' in document) {
        throw new Error(
            'AsyncAPI is not supported: it describes events, not HTTP. Use an OpenAPI 2.0, 3.0 or 3.1 document.',
        );
    }
    const swagger = document['swagger'];
    if (swagger !== undefined) {
        if (swagger === '2.0') {
            return '2.0';
        }
        throw new Error(`Unsupported Swagger version ${JSON.stringify(swagger)}. Use "2.0".`);
    }
    const openapi = document['openapi'];
    if (typeof openapi !== 'string') {
        throw new Error(
            'Not an OpenAPI or Swagger document: it has neither an "openapi" nor a "swagger" field.',
        );
    }
    if (/^3\.0\.\d+/u.test(openapi)) {
        return '3.0';
    }
    if (/^3\.1\.\d+/u.test(openapi)) {
        return '3.1';
    }
    // Newer frameworks write 3.2 unless they are told otherwise.
    const advice = /^3\.\d/u.test(openapi) ? ' Set your framework to write 3.1 or 3.0.' : '';
    throw new Error(
        `Unsupported OpenAPI version ${openapi}. Supported: 2.0, 3.0.x and 3.1.x.${advice}`,
    );
}
