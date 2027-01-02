import { describe, expect, test } from 'bun:test';
import { resolvePointer, type TJsonObject } from '../../../spec/json.ts';
import { describeFiles, describeForms } from './files-and-forms.ts';
import { SpecDocument } from '../../SpecDocument.ts';

const FILE = { type: 'string', format: 'binary' };
const TEXT = { name: 'title', in: 'formData', type: 'string' };
const UPLOAD = { name: 'photo', in: 'formData', type: 'file' };
const MULTIPART = 'multipart/form-data';
const ENCODED = 'application/x-www-form-urlencoded';

/** A document with one operation. */
function withPost(post: TJsonObject, rest: TJsonObject = {}): TJsonObject {
    return { ...rest, paths: { '/photos': { post } } };
}

describe('describeFiles', () => {
    test('gives a file the schema that the document leaves out', () => {
        const content = () => ({
            'image/png': {},
            'application/json': {},
            'image/gif': { schema: {} },
        });
        const document = withPost(
            {
                requestBody: { $ref: '#/components/requestBodies/Photo' },
                responses: { 200: { content: content() } },
            },
            { components: { requestBodies: { Photo: { content: content() } } } },
        );
        describeFiles(new SpecDocument(document, '3.1'));
        const described = { ...content(), 'image/png': { schema: FILE } };
        expect(resolvePointer(document, '#/components/requestBodies/Photo/content')).toEqual(
            described,
        );
        expect(resolvePointer(document, '#/paths/~1photos/post/responses/200/content')).toEqual(
            described,
        );
    });
});

describe('describeForms', () => {
    test.each([
        ['nothing says how it is sent', [TEXT], undefined, undefined, ENCODED],
        ['it has a file', [TEXT, UPLOAD], undefined, undefined, MULTIPART],
        [
            'the first type cannot carry its file',
            [UPLOAD],
            [ENCODED, MULTIPART],
            undefined,
            MULTIPART,
        ],
        ['the document says it', [TEXT], undefined, [MULTIPART], MULTIPART],
        ['JSON is listed first', [TEXT], ['application/json', MULTIPART], [ENCODED], MULTIPART],
    ])('says how a form is sent when %s', (_when, parameters, own, all, expected) => {
        const post: TJsonObject = { parameters, ...(own === undefined ? {} : { consumes: own }) };
        const document = withPost(post, all === undefined ? {} : { consumes: all });
        describeForms(new SpecDocument(document, '2.0'));
        expect(post['consumes']).toEqual([expected]);
    });

    test('leaves an operation without a form alone, and describes an answer that is a file', () => {
        const post: TJsonObject = { responses: { 200: { schema: { type: 'file' } }, 204: {} } };
        describeForms(new SpecDocument(withPost(post), '2.0'));
        expect(post).toEqual({ responses: { 200: { schema: FILE }, 204: {} } });
    });
});
