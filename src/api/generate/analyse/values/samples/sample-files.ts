// Chooses which made-up file a generated test uploads.

import { quote } from '../../../../../generate/index.ts';
import type { TJsonObject } from '../../../spec/json.ts';
import { splitWords } from '../../normalise/index.ts';

/** What the names of fields say about the files in them. */
const NAMED_TYPES: readonly (readonly [words: RegExp, type: string])[] = [
    [/^(?:avatar|banner|cover|icon|image|img|logo|photo|picture|thumbnail)s?$/iu, 'image/png'],
    [/^pdfs?$/iu, 'application/pdf'],
    [/^csvs?$/iu, 'text/csv'],
];

/** The media types that make text without an encoding a file, as hey-api sees it. */
const FILE_TYPE = /^(?:application\/(?:octet-stream|pdf|zip)|image\/(?:gif|jpeg|png|webp))$/u;

/** The types that only say that something is a file. */
const ANY_TYPE = /^(?:application\/octet-stream|\*\/\*)$/u;

/**
 * Whether a schema describes a file: that of OpenAPI 3.0, or that of 3.1, which has a media type and
 * no encoding.
 *
 * @param keywords - The keywords of the schema.
 * @param files - The media types of the files that the body can carry. Without it, it carries none.
 * @returns `true` for a file.
 *
 * @internal
 */
export function isFile(
    keywords: TJsonObject,
    files: ReadonlyMap<string, string> | undefined,
): files is ReadonlyMap<string, string> {
    const { format, contentEncoding, contentMediaType } = keywords;
    const isTyped =
        contentEncoding === undefined &&
        typeof contentMediaType === 'string' &&
        FILE_TYPE.test(contentMediaType);
    return files !== undefined && (format === 'binary' || isTyped);
}

/**
 * Writes the call that makes a file.
 *
 * @param keywords - The keywords of the schema of the file, which can have its media type.
 * @param given - The media types that the document allows, such as `image/png, image/jpeg`.
 * @param name - The name of the field, which tells the type when the document does not.
 * @returns The call as source text.
 *
 * @internal
 */
export function fileCode(keywords: TJsonObject, given: string | undefined, name: string): string {
    const { contentMediaType: own } = keywords;
    const [first = ''] = (given ?? (typeof own === 'string' ? own : '')).split(/[,;]/u);
    const type = first.trim().toLowerCase();
    if (type === 'image/*') {
        return "sampleFile('image/png')";
    }
    if (type !== '' && !ANY_TYPE.test(type)) {
        return `sampleFile(${quote(type)})`;
    }
    const words = splitWords(name);
    const named = NAMED_TYPES.find(([pattern]) => words.some((word) => pattern.test(word)));
    return named === undefined ? 'sampleFile()' : `sampleFile(${quote(named[1])})`;
}
