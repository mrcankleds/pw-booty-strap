import { describe, expect, test } from 'bun:test';
import { childRecord, resolvePointer, type TJsonObject } from '../../../spec/json.ts';
import { streamOf } from '../../operations/stream-info.ts';
import { moveStreams } from './streams.ts';

const PRICE = { type: 'object', properties: { price: { type: 'number' } } };
const EVENTS = 'text/event-stream';

/** Moves the stream of the only operation of a document. */
function moved(get: TJsonObject, rest: TJsonObject = {}, version: '2.0' | '3.1' = '3.1') {
    const operation: TJsonObject = { operationId: 'watchPrices', ...get };
    const document: TJsonObject = { ...rest, paths: { '/prices': { get: operation } } };
    moveStreams(document, version);
    const stream = streamOf(operation);
    const holder = version === '2.0' ? document : (childRecord(document, 'components') ?? {});
    const schemas = childRecord(holder, version === '2.0' ? 'definitions' : 'schemas') ?? {};
    return { operation, document, stream, item: schemas[stream?.schemaName ?? ''], schemas };
}

/** The answers of an operation with some content. */
const answers = (content: TJsonObject): TJsonObject => ({ responses: { 200: { content } } });

describe('a stream of OpenAPI 3', () => {
    test.each([
        EVENTS,
        'text/event-stream; charset=utf-8',
        'application/jsonl',
        'application/x-ndjson',
        'application/json-seq',
        'application/geo+json-seq',
    ])('is taken out of the answers: %s', (type) => {
        const { operation, stream, item } = moved(answers({ [type]: { schema: PRICE } }));
        expect(stream).toEqual({
            type,
            isText: false,
            isOnly: true,
            schemaName: 'WatchPricesStreamItem',
        });
        expect(item).toEqual(PRICE);
        expect(operation['responses']).toEqual({ 200: { content: {} } });
    });

    test('leaves the JSON beside it', () => {
        const json = { 'application/json': { schema: PRICE } };
        const { operation, stream } = moved(answers({ [EVENTS]: {}, ...json }));
        expect(stream).toMatchObject({ isOnly: false, schemaName: undefined });
        expect(operation['responses']).toEqual({ 200: { content: json } });
    });

    test('is copied out of an answer that operations share', () => {
        const shared = { content: { [EVENTS]: { schema: PRICE } } };
        const { document, item } = moved(
            { responses: { 200: { $ref: '#/components/responses/Prices' } } },
            { components: { responses: { Prices: shared } } },
        );
        expect(item).toEqual(PRICE);
        expect(resolvePointer(document, '#/components/responses/Prices')).toEqual(shared);
    });

    test.each([
        ['a list of items', { schema: { type: 'array', items: PRICE } }, PRICE, false],
        ['text', { schema: { type: 'string' } }, { type: 'string' }, true],
        ['whole items', { itemSchema: PRICE }, PRICE, false],
        [
            'events with JSON in them',
            {
                itemSchema: {
                    type: 'object',
                    properties: { data: { type: 'string', contentSchema: PRICE } },
                },
            },
            PRICE,
            false,
        ],
        [
            'events with text in them',
            { itemSchema: { type: 'object', properties: { data: { type: 'string' } } } },
            { type: 'string' },
            true,
        ],
    ])('can be described as %s', (_how, media, expected, isText) => {
        const { stream, item } = moved(answers({ [EVENTS]: media }));
        expect(item).toEqual(expected);
        expect(stream?.isText).toBe(isText);
    });

    test('gets a name that no other schema has', () => {
        const { schemas, stream } = moved(answers({ [EVENTS]: { schema: PRICE } }), {
            components: { schemas: { WatchPricesStreamItem: {}, WatchPricesStreamItem2: {} } },
        });
        expect(stream?.schemaName).toBe('WatchPricesStreamItem3');
        expect(schemas['WatchPricesStreamItem']).toEqual({});
    });

    test('is not found in a refusal, and cannot be claimed by the document', () => {
        const refusal = { responses: { 400: { content: { [EVENTS]: {} } } } };
        const claim = { 'x-pw-booty-strap-stream': { type: EVENTS } };
        const { stream, operation } = moved({ ...refusal, ...claim });
        expect(stream).toBeUndefined();
        expect(operation).toEqual({ operationId: 'watchPrices', ...refusal });
    });
});

describe('a stream of Swagger 2.0', () => {
    const responses = { 200: { description: 'prices', schema: PRICE } };

    test('is found in what the operation produces', () => {
        const { stream, item, operation } = moved({ produces: [EVENTS], responses }, {}, '2.0');
        expect(stream).toMatchObject({ type: EVENTS, isOnly: true });
        expect(item).toEqual(PRICE);
        expect(operation).toMatchObject({ produces: [] });
        expect(operation['responses']).toEqual({ 200: { description: 'prices' } });
    });

    test('leaves the JSON beside it', () => {
        const produces = ['application/json', EVENTS];
        const { stream, operation } = moved({ produces, responses }, {}, '2.0');
        expect(stream?.isOnly).toBe(false);
        expect(operation).toMatchObject({ produces: ['application/json'], responses });
    });

    test('is not guessed from a list for the whole document that has other types', () => {
        const both = { produces: ['application/json', EVENTS] };
        expect(moved({ responses }, both, '2.0').stream).toBeUndefined();
        expect(moved({ responses }, { produces: [EVENTS] }, '2.0').stream).toBeDefined();
    });
});
