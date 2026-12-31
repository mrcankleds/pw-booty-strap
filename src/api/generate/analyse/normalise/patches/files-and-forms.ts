// Describes files and forms in the one way that hey-api can send and read them.

import { arrayOf } from '../../../../../lib/values/index.ts';
import { childRecord, followRef, isRecord, setOwn, type TJsonObject } from '../../../spec/json.ts';
import { forEachOperation, parametersOf } from '../../operations/index.ts';

/** Matches the media types that are always a file. */
const FILE_TYPE = /^(?:(?:audio|font|image|video)\/|application\/(?:octet-stream|pdf|zip)\b)/iu;

/** The media types of a form. Only the first one can carry a file. */
const FORM_TYPES = ['multipart/form-data', 'application/x-www-form-urlencoded'] as const;

/** The schema of a file. */
const FILE_SCHEMA = { type: 'string', format: 'binary' } as const;

/**
 * Lists the bodies of an operation: that of the request, and that of each response.
 *
 * @param document - The whole document.
 * @param operation - The operation.
 * @returns The bodies, with references followed.
 */
function bodiesOf(document: TJsonObject, operation: TJsonObject): readonly TJsonObject[] {
    return [operation['requestBody'], ...Object.values(childRecord(operation, 'responses') ?? {})]
        .map((holder) => followRef(document, holder))
        .filter(isRecord);
}

/**
 * Gives a body that is a file the schema of one, when the document leaves it out. OpenAPI 3.1 says
 * that the media type is enough, but hey-api would send the file as `{}`.
 *
 * @param document - The document, changed in place.
 *
 * @internal
 */
export function describeFiles(document: TJsonObject): void {
    forEachOperation(document, (_path, _method, _pathItem, operation) => {
        for (const body of bodiesOf(document, operation)) {
            const content = childRecord(body, 'content') ?? {};
            for (const [type, media] of Object.entries(content)) {
                if (FILE_TYPE.test(type) && isRecord(media) && media['schema'] === undefined) {
                    setOwn(content, type, { ...media, schema: FILE_SCHEMA });
                }
            }
        }
    });
}

/**
 * Makes each form of Swagger 2.0 say how it is sent, and describes files as OpenAPI 3 does.
 *
 * @remarks
 * hey-api leaves out the fields of a form without `consumes`, and takes the first of several types,
 * also when that one cannot carry the form's file.
 *
 * @param document - The document, changed in place.
 *
 * @internal
 */
export function describeForms(document: TJsonObject): void {
    forEachOperation(document, (_path, _method, pathItem, operation) => {
        const fields = parametersOf(document, pathItem, operation).filter(
            (parameter) => parameter['in'] === 'formData',
        );
        if (fields.length > 0) {
            const listed: unknown = operation['consumes'] ?? document['consumes'];
            const types = arrayOf(listed);
            const [multipart, encoded] = FORM_TYPES;
            const hasFile = fields.some(({ type }) => type === 'file');
            const isMultipart = hasFile || types.find(isFormType) === multipart;
            operation['consumes'] = [isMultipart ? multipart : encoded];
        }
        for (const response of bodiesOf(document, operation)) {
            if (childRecord(response, 'schema')?.['type'] === 'file') {
                response['schema'] = FILE_SCHEMA;
            }
        }
    });
}

/**
 * Whether a media type is one of a form.
 *
 * @param type - The media type.
 * @returns `true` for the two that forms have.
 */
function isFormType(type: unknown): boolean {
    return FORM_TYPES.some((form) => form === type);
}
