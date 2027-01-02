// Turns the positional arguments of an endpoint method, `[identifier] [body] [options]`, into the
// options object that a bound operation takes.

import { isRecord } from '../../../lib/values/index.ts';
import type { IOperationMeta } from '../../types/index.ts';
import type { TBoundCall, TBoundRawCall, TBoundStream } from '../OperationBinder.ts';

/**
 * An endpoint method, before the final typing.
 *
 * @typeParam TResult - What it resolves with.
 *
 * @internal
 */
export type TPositionalCall<TResult = unknown> = (...args: readonly unknown[]) => Promise<TResult>;

/**
 * One operation behind an endpoint method.
 *
 * @internal
 */
export interface IBoundForm {
    /** The operation's metadata. */
    readonly meta: IOperationMeta;
    /** The names of its path parameters, in path order. */
    readonly parameters: readonly string[];
    /** The bound operation. */
    readonly call: TBoundCall;
    /** The bound operation without any checks. */
    readonly raw: TBoundRawCall;
    /** Opens the stream of the operation. */
    readonly stream: TBoundStream;
}

/**
 * Sends a call to one operation, and picks what it resolves with.
 *
 * @typeParam TResult - What it resolves with.
 *
 * @internal
 */
export type TSendForm<TResult = unknown> = (form: IBoundForm, options: object) => Promise<TResult>;

/**
 * Whether a value can stand in a path: text, a number, a boolean or a big integer.
 *
 * @param value - The value to test.
 * @returns `true` for scalars.
 *
 * @internal
 */
export function isScalar(value: unknown): value is string | number | bigint | boolean {
    return ['string', 'number', 'bigint', 'boolean'].includes(typeof value);
}

/**
 * Whether a value can fill a path parameter: a scalar, or a list of them for a parameter that takes
 * several values.
 *
 * @param value - The value to test.
 * @returns `true` for scalars and lists. The items of a list are not looked at.
 */
function isIdentifier(value: unknown): boolean {
    return isScalar(value) || Array.isArray(value);
}

/**
 * Checks one path parameter before it reaches the URL.
 *
 * @remarks
 * An empty value would turn `DELETE /users/{id}` into `DELETE /users/`, and a dot segment is
 * removed when the URL is parsed, so both would reach a different endpoint than the one named.
 * The message leaves the value out, because identifiers can be private.
 *
 * @param route - The operation's method and path, for the message.
 * @param name - The parameter's name.
 * @param value - The value to check.
 * @throws A `TypeError` when the value cannot identify anything.
 */
function assertIdentifier(route: string, name: string, value: unknown): void {
    if (Array.isArray(value) && value.length > 0) {
        for (const item of value) {
            assertScalar(route, name, item);
        }
        return;
    }
    assertScalar(route, name, value);
}

/**
 * Checks one value of a path parameter, as {@link assertIdentifier} describes.
 *
 * @param route - The operation's method and path, for the message.
 * @param name - The parameter's name.
 * @param value - The value to check.
 * @throws A `TypeError` when the value cannot identify anything.
 */
function assertScalar(route: string, name: string, value: unknown): void {
    if (!isScalar(value) || Number.isNaN(value) || ['', '.', '..'].includes(String(value))) {
        const actual = isScalar(value)
            ? 'an unusable value'
            : value === null
              ? 'null'
              : typeof value;
        throw new TypeError(`${route} needs a value for "${name}", but got ${actual}.`);
    }
}

/**
 * Reads the path parameters of a call from its first argument.
 *
 * @param route - The operation's method and path, for the messages.
 * @param parameters - The names of the path parameters.
 * @param identifier - The argument: the value itself for one parameter, or an object of them.
 * @returns The path parameters by name.
 * @throws A `TypeError` when a parameter is missing or unusable.
 */
function pathOf(
    route: string,
    parameters: readonly string[],
    identifier: unknown,
): Readonly<Record<string, unknown>> {
    const [only, ...others] = parameters;
    if (only !== undefined && others.length === 0) {
        assertIdentifier(route, only, identifier);
        return { [only]: identifier };
    }
    if (!isRecord(identifier)) {
        throw new TypeError(
            `${route} needs an object with ${parameters.map((name) => `"${name}"`).join(', ')}.`,
        );
    }
    for (const name of parameters) {
        assertIdentifier(route, name, identifier[name]);
    }
    return identifier;
}

/**
 * Builds the positional call of one operation. Where each argument goes is worked out here, once,
 * rather than on every call.
 *
 * @typeParam TResult - What the call resolves with.
 * @param form - The operation.
 * @param send - Sends the call, and picks what it resolves with.
 * @returns The call, which rejects with a `TypeError` when an argument is unusable.
 *
 * @internal
 */
export function positionalCall<TResult>(
    form: IBoundForm,
    send: TSendForm<TResult>,
): TPositionalCall<TResult> {
    const { meta, parameters } = form;
    const route = `${meta.method} ${meta.path}`;
    const hasPath = parameters.length > 0;
    const bodyIndex = hasPath ? 1 : 0;
    const optionsIndex = meta.hasBody === true ? bodyIndex + 1 : bodyIndex;
    return async (...args) => {
        const options = args[optionsIndex];
        if (options !== undefined && !isRecord(options)) {
            throw new TypeError(
                `${route} takes its options as an object, such as { query: { … } }.`,
            );
        }
        const body = meta.hasBody === true ? args[bodyIndex] : undefined;
        return send(form, {
            ...options,
            ...(hasPath ? { path: pathOf(route, parameters, args[0]) } : {}),
            ...(body === undefined ? {} : { body }),
        });
    };
}

/**
 * Joins the two forms of a method, such as `get()` and `get(id)`, into one call.
 *
 * @remarks
 * The first argument decides, by how many path parameters the endpoint's own path has:
 *
 * - none: a scalar is an item's identifier, and so is a list unless the endpoint takes a body;
 *   anything else is a body or options;
 * - one: a scalar identifies the endpoint, and an object names both parameters of an item;
 * - more: both take an object, and an item's has one more name in it
 *
 * @typeParam TResult - What the call resolves with.
 * @param collection - The operation on the endpoint's own path.
 * @param item - The operation on one of its items.
 * @param send - Sends the call, and picks what it resolves with.
 * @returns The joined call.
 *
 * @internal
 */
export function eitherCall<TResult>(
    collection: IBoundForm,
    item: IBoundForm,
    send: TSendForm<TResult>,
): TPositionalCall<TResult> {
    const onCollection = positionalCall(collection, send);
    const onItem = positionalCall(item, send);
    const { hasBody } = collection.meta;
    if (collection.parameters.length === 0) {
        return async (...args) => {
            const [first] = args;
            // `delete(user.id)` with no id must not quietly act on every user instead.
            const isMissing = args.length > 0 && first === undefined;
            const isItem = hasBody === true ? isScalar(first) : isIdentifier(first);
            return isMissing || isItem ? onItem(...args) : onCollection(...args);
        };
    }
    if (collection.parameters.length === 1) {
        return async (...args) => (isRecord(args[0]) ? onItem(...args) : onCollection(...args));
    }
    const extra = item.parameters.at(-1) ?? '';
    return async (...args) =>
        isRecord(args[0]) && extra in args[0] ? onItem(...args) : onCollection(...args);
}
