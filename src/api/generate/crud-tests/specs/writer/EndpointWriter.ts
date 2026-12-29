// Writes the statements that the generated tests of one endpoint are made of.

import type { IRefusalStatuses } from '../../../../../define-config.ts';
import { lastParameter, parameterNames } from '../../../../path-pattern.ts';
import {
    comparableFields,
    identifierKind,
    itemIn,
    type IComparison,
} from '../../comparable-fields.ts';
import { bodyOperation, optionsName, type ITestInput, type TBodyMethod } from '../../emit-data.ts';
import {
    identifierField,
    identifierSchema,
    sharedNames,
    type IEndpointModel,
    type ISharedNames,
    type ITestedOperation,
} from '../../endpoint-models.ts';
import { keyOf, literal, quote } from '../../../../../generate/index.ts';

/** What stands for `PUT` and `PATCH` in a loop that runs the same tests for both. */
export const EITHER = {
    /** The variable with the name of the method. */
    method: 'method',
    /** The variable with the function that makes its body. */
    maker: 'makeBody',
} as const;

/** The arguments of a call, as source text. Those that are left out are not passed. */
interface ICallArguments {
    /** The variable of the client. Without it, that of the test's own identity. */
    readonly client?: string;
    /** The identifier. */
    readonly id?: string | undefined;
    /** The body. */
    readonly body?: string | undefined;
    /** The options. */
    readonly options?: string | undefined;
}

/**
 * Writes the check of a status. With several right statuses, the check gets a message, because the
 * one of `toContain` calls the list "received" and the status "expected".
 *
 * @param status - The status, as source text.
 * @param accepted - The statuses that are right.
 * @returns The statement.
 *
 * @internal
 */
export function expectStatus(status: string, accepted: readonly number[]): string {
    const [only] = accepted;
    return accepted.length === 1
        ? `expect(${status}).toBe(${String(only)});`
        : `expect([${accepted.join(', ')}], \`Status \${String(${status})} is not ${accepted.join(' or ')}\`).toContain(${status});`;
}

/**
 * Puts an expected item in the property that holds it in the response.
 *
 * @param item - The item, as source text.
 * @param wrapper - The property, when there is one.
 * @returns The expected response.
 *
 * @internal
 */
export function wrapped(item: string, wrapper: string | undefined): string {
    return wrapper === undefined ? item : `{ ${wrapper}: ${item} }`;
}

/**
 * Writes the call that keeps only some fields of an object.
 *
 * @param source - The object, as source text.
 * @param fields - The fields to keep.
 * @returns The call.
 *
 * @internal
 */
export function picked(source: string, fields: readonly string[]): string {
    return `pick(${source}, ${fields.map(quote).join(', ')})`;
}

/**
 * Writes the access of a property.
 *
 * @param name - The property.
 * @returns The access, such as `.orderId` or `['order-id']`.
 *
 * @internal
 */
export function member(name: string): string {
    return keyOf(name) === name ? `.${name}` : `[${literal(name)}]`;
}

/**
 * Whether the schema says that an operation can answer with a status.
 *
 * @param operation - The operation.
 * @param status - The status.
 * @returns `true` when it does.
 *
 * @internal
 */
export function isDeclared(operation: ITestedOperation, status: number): boolean {
    return operation.shape.statuses.includes(String(status));
}

/**
 * Writes the statements that the tests of one endpoint share.
 *
 * @internal
 */
export class EndpointWriter {
    /** The API. */
    public readonly input: ITestInput;
    /** The endpoint. */
    public readonly model: IEndpointModel;
    /** The names of what the tests of a file share. */
    public readonly shared: ISharedNames;
    /** Whether `PUT` and `PATCH` are written as {@link EITHER}, for a loop that runs both. */
    readonly #isForEither: boolean;

    /**
     * Creates a writer.
     *
     * @param input - The API.
     * @param model - The endpoint.
     * @param isForEither - Whether it writes for a loop over `PUT` and `PATCH`.
     */
    public constructor(input: ITestInput, model: IEndpointModel, isForEither = false) {
        const { maker } = EITHER;
        this.input = input;
        this.model = isForEither
            ? { ...model, names: { ...model.names, put: maker, patch: maker } }
            : model;
        this.shared = sharedNames(model);
        this.#isForEither = isForEither;
    }

    /**
     * Makes a writer for a loop over `PUT` and `PATCH`. What it writes for one of them is the same as
     * for the other, unless they really differ.
     *
     * @returns The writer, for the same endpoint.
     */
    public forEither(): EndpointWriter {
        return new EndpointWriter(this.input, this.model, true);
    }

    /**
     * Writes the name of a method, or of another action in `permissions`.
     *
     * @param name - The name, such as `put` or `list`.
     * @returns The name in quotes, or the variable of the loop that it is written for.
     */
    public nameOf(name: string): string {
        return this.#isForEither ? EITHER.method : quote(name);
    }

    /**
     * Says what a request to the endpoint's own path needs first.
     *
     * @returns `parent` when the path has parameters.
     */
    public get ownNeed(): 'parent' | undefined {
        return parameterNames(this.model.path).length === 0 ? undefined : 'parent';
    }

    /**
     * Writes the statement that opens the endpoint.
     *
     * @param client - The variable of the client. Without it, that of the test's own identity.
     * @param api - The clients to take it from.
     * @returns The statement.
     */
    public open(client = this.model.names.client, api = 'api'): string {
        return `const ${client} = ${api}.${this.input.slug}.endpoint(${quote(this.model.path)});`;
    }

    /**
     * Writes the statement that takes what a test needs from what its file shares.
     *
     * @param needs - What it needs.
     * @param operation - The operation that it calls.
     * @returns The statement, or none.
     */
    public take(needs: 'item' | 'parent' | undefined, operation: ITestedOperation): string[] {
        if (needs === undefined) {
            return [];
        }
        const variable = needs === 'parent' ? 'parent' : this.idName(operation);
        return [`const ${variable} = ${this.shared[needs]}.id();`];
    }

    /**
     * Writes a call of an endpoint method.
     *
     * @param operation - The operation.
     * @param form - `.withResponse`, `.raw`, or nothing for the plain call.
     * @param args - The arguments. The parameters that the operation needs are added.
     * @returns The call.
     */
    public call(operation: ITestedOperation, form: string, args: ICallArguments): string {
        const needed = optionsName(operation);
        const options =
            args.options ?? (needed === undefined ? undefined : `await ${needed}({ api })`);
        const list = [args.id, args.body, options].filter((argument) => argument !== undefined);
        const { client = this.model.names.client } = args;
        const isEither = this.#isForEither && /^(?:PUT|PATCH)$/u.test(operation.method);
        const method = isEither ? `[${EITHER.method}]` : `.${operation.method.toLowerCase()}`;
        return `${client}${method}${form}(${list.join(', ')})`;
    }

    /**
     * Writes the check that a request succeeded.
     *
     * @param operation - The operation.
     * @param status - The status as source text. Without it, that of `response`.
     * @returns The statement.
     */
    public expectSuccess(operation: ITestedOperation, status = 'response.status'): string {
        const declared = operation.shape.statuses
            .filter((name) => /^2\d\d$/u.test(name))
            .map(Number);
        return declared.length > 0
            ? expectStatus(status, declared)
            : `expect(${status}).toBeLessThan(300);`;
    }

    /**
     * Lists the statuses that a refused request may have: those of the config, or else those that the
     * operation declares, or all the usual ones when it declares none.
     *
     * @param operation - The operation.
     * @param kind - What is refused.
     * @param usual - The statuses that APIs use for the refusal.
     * @returns The statuses.
     */
    public refusals(
        operation: ITestedOperation,
        kind: keyof IRefusalStatuses,
        usual: readonly number[],
    ): readonly number[] {
        const declared = usual.filter((status) => isDeclared(operation, status));
        return this.input.refusals[kind] ?? (declared.length > 0 ? declared : usual);
    }

    /**
     * Compares what a method sends with a response.
     *
     * @param method - The method.
     * @param response - The schema of the response.
     * @returns The fields to compare.
     */
    public comparison(method: TBodyMethod, response: unknown): IComparison {
        const { document } = this.input;
        const schema = bodyOperation(this.model, method)?.shape.body?.schema;
        const comparison = comparableFields(document, schema, response);
        const item = comparison.sentIn === undefined ? schema : itemIn(document, schema).item;
        const own = identifierField(document, this.model, item);
        // Servers often choose the identifier themselves, whatever a POST says.
        return method === 'post' && own !== undefined && comparison.fields.includes(own)
            ? {
                  ...comparison,
                  isWhole: false,
                  fields: comparison.fields.filter((name) => name !== own),
              }
            : comparison;
    }

    /**
     * Writes what a response must hold after a body was sent.
     *
     * @param comparison - The fields to compare.
     * @param body - The body, as source text.
     * @returns The expected object.
     */
    public expected(comparison: IComparison, body: string): string {
        const { fields, isWhole, wrapper, sentIn } = comparison;
        const item = sentIn === undefined ? body : `${body}.${sentIn}`;
        return wrapped(isWhole ? item : picked(item, fields), wrapper);
    }

    /**
     * Names the variable that holds the identifier of an item.
     *
     * @param operation - An operation on an item, or the one that lists them.
     * @returns `id`, or `ids` when the path has several parameters.
     */
    public idName(operation: ITestedOperation): string {
        return parameterNames(operation.path).length > 1 ? 'ids' : 'id';
    }

    /**
     * Writes the value of an item's own identifier for a body.
     *
     * @param operation - An operation on the item.
     * @param schema - The schema of the identifier in the body, which can have another type than the
     *   one in the path.
     * @returns The value, such as `id`, `ids.orderId` or `String(id)`.
     */
    public idValue(operation: ITestedOperation, schema: unknown): string {
        const { document } = this.input;
        const value =
            this.idName(operation) === 'id' ? 'id' : `ids${member(lastParameter(operation.path))}`;
        const given = identifierKind(document, identifierSchema(operation));
        const needed = identifierKind(document, schema);
        if (given === undefined || needed === undefined || given === needed) {
            return value;
        }
        return `${needed === 'text' ? 'String' : 'Number'}(${value})`;
    }
}
