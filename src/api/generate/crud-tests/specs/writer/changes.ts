// What the generated tests of an endpoint change, and how that is undone.

import { parameterNames } from '../../../../path-pattern.ts';
import { bodyOperation } from '../../emit-data.ts';
import type { IEndpointModel, ITestedOperation } from '../../endpoint-models.ts';
import { quote } from '../../../../../generate/index.ts';
import type { EndpointWriter } from './EndpointWriter.ts';
import type { IGeneratedTest } from './generated-test.ts';

/**
 * Whether the tests of an endpoint change something that was there before them, instead of a record
 * that each file creates for itself. Then they all have to run in turn.
 *
 * @param model - The endpoint.
 * @returns `true` for an endpoint that holds one thing, and for one without a `POST`.
 *
 * @internal
 */
export function changesWhatExists(model: IEndpointModel): boolean {
    return model.isSingle || model.own.post === undefined;
}

/**
 * Whether a test only reads: also what it needs is there already, and not created for it.
 *
 * @param model - The endpoint.
 * @param test - The test.
 * @returns `true` when the test suits a live site.
 *
 * @internal
 */
export function changesNothing(model: IEndpointModel, test: IGeneratedTest): boolean {
    const { kind, needs, operation } = test;
    if (kind === 'permissions') {
        // Somebody may have to sign in first, which is a change too.
        return false;
    }
    const source = needs === 'parent' ? model.parent : model;
    return operation.method === 'GET' && (needs === undefined || source?.own.post === undefined);
}

/**
 * Writes what keeps a test from making changes that nothing undoes.
 *
 * @param writer - Writes for the endpoint.
 * @param operation - The operation that the test calls.
 * @returns A statement that skips the test unless the user allows them, or nothing.
 *
 * @internal
 */
export function guard(writer: EndpointWriter, operation: ITestedOperation): readonly string[] {
    const { path, own, item, isSingle, parent } = writer.model;
    if (operation.method === 'GET') {
        return [];
    }
    const allow = `DATA.skipUnlessAllowed(${quote(path)});`;
    if (operation.method === 'POST') {
        return item.delete === undefined ? [allow] : [];
    }
    if (!isSingle) {
        // Without a POST, the item is one that was there before.
        return own.post === undefined ? [allow] : [];
    }
    if (parameterNames(path).length > 0) {
        return parent?.own.post === undefined
            ? [allow]
            : [`DATA.skipIfParentIsShared(${quote(path)});`];
    }
    return restoring(writer) === undefined ? [allow] : [];
}

/**
 * Finds how the value of an endpoint that holds one thing can be put back.
 *
 * @param writer - Writes for the endpoint.
 * @returns The operations that read it and put it back and the fields it needs, or `undefined` when it
 *   cannot be put back.
 */
function restoring(writer: EndpointWriter):
    | {
          readonly get: ITestedOperation;
          readonly change: ITestedOperation;
          readonly fields: readonly string[];
      }
    | undefined {
    const { isSingle, own, path } = writer.model;
    const { get } = own;
    const method = own.put === undefined ? 'patch' : 'put';
    const change = bodyOperation(writer.model, method);
    if (!isSingle || get === undefined || change === undefined || parameterNames(path).length > 0) {
        return undefined;
    }
    const comparison = writer.comparison(method, get.shape.response);
    const { fields, isWhole, wrapper, sentIn } = comparison;
    const isPlain = isWhole && wrapper === undefined && sentIn === undefined;
    return isPlain && fields.length > 0 ? { get, change, fields } : undefined;
}

/**
 * Writes the hooks that put back the value of an endpoint that holds one thing.
 *
 * @param writer - Writes for the endpoint.
 * @returns The lines, or none for any other endpoint.
 *
 * @internal
 */
export function putBack(writer: EndpointWriter): readonly string[] {
    const found = restoring(writer);
    if (found === undefined) {
        return [];
    }
    const { get, change, fields } = found;
    const names = fields.map(quote).join(', ');
    return [
        `const original = DATA.original(${quote(writer.model.path)}, [${names}], {`,
        '    read: async ({ api }) => {',
        `        ${writer.open()}`,
        `        return ${writer.call(get, '', {})};`,
        '    },',
        '    write: async ({ api }, body) => {',
        `        ${writer.open()}`,
        `        const { status } = await ${writer.call(change, '.raw', { body: 'body' })};`,
        `        ${writer.expectSuccess(change, 'status')}`,
        '    },',
        '});',
        'test.beforeAll(async ({ api }) => original.read({ api }));',
        'test.afterAll(async ({ api }) => original.putBack({ api }));',
        '',
    ];
}
