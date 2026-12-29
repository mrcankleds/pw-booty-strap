// The tests of requests that an endpoint has to refuse.

import { lastParameter, parameterNames } from '../../../../path-pattern.ts';
import { allowedValues, mergedSchema } from '../../../analyse/schemas.ts';
import { brokenFields, limitOf, rangeOf } from '../../../analyse/values/index.ts';
import type { TJsonObject } from '../../../spec/json.ts';
import { itemIn } from '../../comparable-fields.ts';
import { fieldsSchema, optionsName, type TBodyMethod } from '../../emit-data.ts';
import { identifierField, identifierSchema, type ITestedOperation } from '../../endpoint-models.ts';
import { keyOf } from '../../../../../generate/index.ts';
import {
    expectStatus,
    type EndpointWriter,
    type IGeneratedTest,
    type ITestTable,
} from '../writer/index.ts';
import { requestBody } from './working-tests.ts';

/** The largest identifier that every database accepts, and that few have reached. */
const LARGEST_ID = 2_147_483_647;

/** The shortest limit on a text identifier that leaves room for one that no item has. */
const SHORTEST_UNKNOWN_TEXT = 8;

/** A request that a test sends, and what it needs. */
export interface IRequest {
    /** The operation. */
    readonly operation: ITestedOperation;
    /** What has to exist first. */
    readonly needs: 'item' | 'parent' | undefined;
    /** The function that makes its body. */
    readonly maker?: string | undefined;
}

/**
 * Names the variable with the identifier that a request is sent with.
 *
 * @param writer - Writes for the endpoint.
 * @param request - The request.
 * @returns The name, or `undefined` when it takes none.
 *
 * @internal
 */
export function identifierOf(writer: EndpointWriter, request: IRequest): string | undefined {
    return request.needs === 'item' ? writer.idName(request.operation) : request.needs;
}

/**
 * Describes the test of a request from somebody who has not signed in.
 *
 * @param writer - Writes for the endpoint.
 * @param request - The request.
 * @returns The test, or none when anybody may send the request.
 *
 * @internal
 */
export function anonymousTest(
    writer: EndpointWriter,
    request: IRequest,
): readonly IGeneratedTest[] {
    const { operation, needs, maker } = request;
    const { security } = operation;
    if (security.length === 0 || security.some((group) => group.length === 0)) {
        return [];
    }
    const options = optionsName(operation);
    const call = writer.call(operation, '.raw', {
        id: identifierOf(writer, request),
        body: maker === undefined ? undefined : 'body',
        options:
            options === undefined
                ? '{ anonymous: true }'
                : `{ ...(await ${options}({ api })), anonymous: true }`,
    });
    return [
        {
            kind: 'access',
            setting: 'noSignIn',
            operation,
            title: 'without a sign-in is refused',
            tags: ['check.negative', 'security.auth'],
            needs,
            steps: {
                arrange: maker === undefined ? [] : [`const body = await ${maker}({ api });`],
                act: [`const { status } = await ${call};`],
                assert: [
                    expectStatus('status', writer.refusals(operation, 'noSignIn', [401, 403])),
                ],
            },
        },
    ];
}

/**
 * Describes the test that sends a body with each broken rule of the schema.
 *
 * @param writer - Writes for the endpoint.
 * @param request - The request.
 * @param method - Its method.
 * @returns The test, or none when the schema has no rules.
 *
 * @internal
 */
export function brokenTest(
    writer: EndpointWriter,
    request: IRequest,
    method: TBodyMethod,
): readonly IGeneratedTest[] {
    const { operation, needs, maker } = request;
    const tables = brokenRules(writer, operation, method);
    if (maker === undefined || tables.length === 0) {
        return [];
    }
    const call = writer.call(operation, '.raw', {
        id: identifierOf(writer, request),
        body: 'body',
    });
    return [
        {
            kind: 'validation',
            setting: 'brokenValues',
            operation,
            title: { variable: 'broken', tables, outcome: 'is refused' },
            tags: ['check.negative', 'check.validation'],
            needs,
            steps: {
                arrange: [`const body = ${requestBody(writer, operation, method, 'change')};`],
                act: [`const { status } = await ${call};`],
                assert: [
                    expectStatus('status', writer.refusals(operation, 'brokenValues', [400, 422])),
                ],
            },
        },
    ];
}

/**
 * Lists the changes to a body that the API has to refuse.
 *
 * @param writer - Writes for the endpoint.
 * @param operation - The operation.
 * @param method - Its method.
 * @returns The required fields that are left out, and the values that break a rule. They are apart,
 *   because a `PATCH` may leave out any field. An item's own identifier is in neither, because many
 *   servers do not look at it.
 */
function brokenRules(
    writer: EndpointWriter,
    operation: ITestedOperation,
    method: TBodyMethod,
): readonly ITestTable[] {
    const { document } = writer.input;
    const schema = fieldsSchema(operation);
    const { item, wrapper } = itemIn(document, schema);
    const key = identifierField(document, writer.model, item) ?? '';
    const own = wrapper === undefined ? key : `${wrapper}.${key}`;
    const rules = brokenFields({ document, variant: 0 }, schema).filter(({ problem }) => {
        const [, path = ''] = problem.split(' ');
        return path !== own && !path.startsWith(`${own}.`);
    });
    const tableOf = (kind: 'BROKEN' | 'MISSING'): ITestTable => ({
        kind,
        method: operation.method,
        rows: new Map(
            rules
                .filter(({ problem }) => problem.startsWith('without ') === (kind === 'MISSING'))
                .map(({ problem, field, code }) => [problem, `{ ${keyOf(field)}: ${code} }`]),
        ),
    });
    return (method === 'patch' ? (['BROKEN'] as const) : (['MISSING', 'BROKEN'] as const))
        .map(tableOf)
        .filter(({ rows }) => rows.size > 0);
}

/**
 * Describes the test of an item that does not exist.
 *
 * @param writer - Writes for the endpoint.
 * @param operation - An operation on an item.
 * @param maker - The function that makes its body.
 * @returns The test, or none when the schema does not tell what an unknown identifier looks like.
 *
 * @internal
 */
export function unknownTest(
    writer: EndpointWriter,
    operation: ITestedOperation,
    maker?: string,
): readonly IGeneratedTest[] {
    const parameter = lastParameter(operation.path);
    const unknown = unknownId(writer, operation);
    // A PUT that can answer 201 creates the item instead.
    const mayCreate = operation.shape.statuses.includes('201');
    if (unknown === undefined || mayCreate || writer.model.isSingle) {
        return [];
    }
    const isOnly = parameterNames(operation.path).length === 1;
    const call = writer.call(operation, '.raw', {
        id: isOnly ? unknown : `{ ...ids, ${keyOf(parameter)}: ${unknown} }`,
        body: maker === undefined ? undefined : 'body',
    });
    return [
        {
            kind: 'validation',
            setting: 'unknownId',
            operation,
            title: `with an unknown ${parameter} is refused`,
            tags: ['check.negative'],
            needs: isOnly ? undefined : 'item',
            steps: {
                arrange: maker === undefined ? [] : [`const body = await ${maker}({ api });`],
                act: [`const { status } = await ${call};`],
                assert: [expectStatus('status', writer.refusals(operation, 'unknownId', [404]))],
            },
        },
    ];
}

/**
 * Makes an identifier that no item has.
 *
 * @param writer - Writes for the endpoint.
 * @param operation - An operation on an item.
 * @returns The identifier as source text, or `undefined` when the schema limits it too much.
 */
function unknownId(writer: EndpointWriter, operation: ITestedOperation): string | undefined {
    const merged = mergedSchema(writer.input.document, identifierSchema(operation));
    if (merged === undefined) {
        return undefined;
    }
    const { keywords, types } = merged;
    if (allowedValues(keywords) !== undefined || keywords['pattern'] !== undefined) {
        return undefined;
    }
    if (types[0] === 'integer' || types[0] === 'number') {
        // A smaller number than this may be a real record, which the test would change or delete.
        const { high = LARGEST_ID } = rangeOf(keywords);
        return high < LARGEST_ID ? undefined : String(LARGEST_ID);
    }
    return types[0] === 'string' ? unknownText(keywords) : undefined;
}

/**
 * Makes a text that identifies nothing.
 *
 * @param keywords - The keywords of the identifier's schema.
 * @returns The text as source, or `undefined` for a format that only the API knows, and for a
 *   limit so short that a real item may have the text.
 */
function unknownText(keywords: TJsonObject): string | undefined {
    const { format } = keywords;
    if (format === 'uuid') {
        return 'crypto.randomUUID()';
    }
    const longest = limitOf(keywords, 'maxLength');
    const limit = longest === undefined ? '' : `, ${String(longest)}`;
    const isShort = longest !== undefined && longest < SHORTEST_UNKNOWN_TEXT;
    return format === undefined && !isShort ? `uniqueText('missing'${limit})` : undefined;
}
