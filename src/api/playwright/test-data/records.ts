// Creates the records that tests work with, through the API.

import { isRecord } from '../../../lib/values/index.ts';
import { skipTest } from '../../../lib/skip-test.ts';
import { lastParameter, parameterNames, readTemplate } from '../../path-pattern.ts';
import type { IApiDefinition, ITestDataFixtures } from '../../types/index.ts';
import { createdIdentifier } from '../clean-up/index.ts';
import type { ICreatedRecord } from './SharedRecord.ts';

/**
 * Makes something for one test.
 *
 * @typeParam T - What it makes.
 *
 * @public
 */
export type TMakeTestData<T> = (fixtures: ITestDataFixtures) => Promise<T>;

/**
 * Creates a record for one test, and gives its identifier.
 *
 * @typeParam TIdentifier - The type of the identifier.
 *
 * @public
 */
export interface IMakeRecord<TIdentifier> {
    (fixtures: IMakeRecordFixtures): Promise<TIdentifier>;
    /** Does the same, and also gives the body that the record was created from. */
    readonly withBody: (fixtures: IMakeRecordFixtures) => Promise<ICreatedRecord<TIdentifier>>;
}

/**
 * What creating a record needs from a test.
 *
 * @public
 */
export interface IMakeRecordFixtures extends ITestDataFixtures {
    /** Who creates the record, when that is not who makes its values and what it belongs to. */
    readonly creator?: ITestDataFixtures['api'];
}

/**
 * What a record is created from.
 *
 * @public
 */
export interface IRecordParts {
    /** Makes the body of the `POST`. */
    readonly body?: TMakeTestData<unknown>;
    /** Makes its query and header parameters. */
    readonly options?: TMakeTestData<unknown>;
    /** Finds what the endpoint belongs to. */
    readonly parent?: TMakeTestData<unknown>;
    /**
     * Whether the item's path needs the identifier as a number, or with `false` as text. Leave it out
     * when the API's answer already gives it that way.
     */
    readonly isNumbered?: boolean;
}

/** What a typed client gives for a `POST`. */
interface IPostAnswer {
    /** The checked body. */
    readonly data: unknown;
    /** The response. */
    readonly response: Response;
}

/** A method of an endpoint, as far as creating a record needs it. */
interface IPostMethod {
    /** Sends the request and gives the response too. */
    readonly withResponse: (...args: readonly unknown[]) => Promise<IPostAnswer>;
}

/** The part of a typed client that opens an endpoint of any API. */
interface IOpensEndpoints {
    /** Opens an endpoint. */
    readonly endpoint: (path: string) => {
        readonly get?: (identifier: unknown) => Promise<unknown>;
        readonly post: IPostMethod;
    };
}

/**
 * Whether a value is a typed client.
 *
 * @param client - The value.
 * @returns `true` when it can open endpoints.
 */
function opensEndpoints(client: unknown): client is IOpensEndpoints {
    return isRecord(client) && typeof client['endpoint'] === 'function';
}

/**
 * Finds the client of an API.
 *
 * @param fixtures - The fixtures of the test.
 * @param slug - The API's slug.
 * @returns The client.
 * @throws An `Error` when the test has no such client.
 */
export function clientOf(fixtures: ITestDataFixtures, slug: string): IOpensEndpoints {
    const client = Object.entries<unknown>(fixtures.api).find(([name]) => name === slug)?.[1];
    if (!opensEndpoints(client)) {
        throw new Error(`The test has no \`api.${slug}\`.`);
    }
    return client;
}

/**
 * Reads the identifier from a `Location` header, when that is the path of an item. It can also be
 * that of something else, such as the job that creates the item.
 *
 * @param response - The response to a `POST`.
 * @param item - The path of the endpoint's items.
 * @returns The identifier, or `undefined` without such a header.
 */
function locatedIdentifier(response: Response, item: string): string | undefined {
    const location = response.headers.get('location') ?? '';
    if (location === '' || !URL.canParse(location, 'http://localhost')) {
        return undefined;
    }
    const { pathname } = new URL(location, 'http://localhost');
    const segments = pathname.split('/').filter((segment) => segment !== '');
    const depth = item.split('/').filter((segment) => segment !== '').length;
    // Whatever comes before the item's own path is that of the API.
    const base = `/${segments.slice(0, -depth).join('/')}`;
    return readTemplate(pathname, base, item)?.[lastParameter(item)];
}

/**
 * Gives an identifier the type that the API's paths need.
 *
 * @param identifier - The identifier, as the API's answer has it.
 * @param isNumbered - Whether it has to be a number, or with `false` text.
 * @returns The identifier in that type, or as it was when no number is exactly the same.
 */
function asIdentifier(
    identifier: string | number,
    isNumbered: boolean | undefined,
): string | number {
    if (isNumbered !== true) {
        return isNumbered === false ? String(identifier) : identifier;
    }
    const value = Number(identifier);
    return String(value) === identifier && Number.isSafeInteger(value) ? value : identifier;
}

/**
 * Gives identifiers the parameter names of another path, which may call them something else.
 *
 * @param names - The names, in path order.
 * @param identifier - One value, or an object of values in path order.
 * @returns The values by name.
 */
export function named(
    names: readonly string[],
    identifier: unknown,
): Readonly<Record<string, unknown>> {
    const values = isRecord(identifier) ? Object.values(identifier) : [identifier];
    return Object.fromEntries(names.map((name, index) => [name, values[index]]));
}

/** What to create an item of, and where. */
export interface IRecordPlan {
    /** The API's slug. */
    readonly slug: IApiDefinition['slug'];
    /** The endpoint's path. */
    readonly endpoint: string;
    /** The path of its items. */
    readonly item: string;
    /** What to create the item from. */
    readonly parts: IRecordParts;
}

/**
 * Finds the identifier of the item that a `POST` created.
 *
 * @param answer - What the client gave.
 * @param plan - What was created, and where.
 * @param parents - The identifiers of what it belongs to, by name.
 * @returns The identifier, or `undefined` when the answer does not clearly say.
 */
function identifierFrom(
    answer: IPostAnswer,
    plan: IRecordPlan,
    parents: Readonly<Record<string, unknown>>,
): string | number | undefined {
    const { data, response } = answer;
    const { item, parts } = plan;
    const known = Object.fromEntries(
        Object.entries(parents).map(([name, value]) => [name, String(value)]),
    );
    const described = createdIdentifier({ status: response.status, body: data }, item, known);
    const located = locatedIdentifier(response, item);
    // The header is the more certain one, but it is always text.
    const own = located === undefined || String(described) === located ? described : located;
    return own === undefined ? undefined : asIdentifier(own, parts.isNumbered);
}

/**
 * Creates an item through the API.
 *
 * @param plan - What to create, and where.
 * @param fixtures - The fixtures of the test.
 * @returns The API's answer, the body it was sent, and the item's identifier: an object when its
 *   path has several.
 */
export async function createRecord(
    plan: IRecordPlan,
    fixtures: IMakeRecordFixtures,
): Promise<ICreatedRecord<unknown> & { readonly data: unknown }> {
    const { slug, endpoint, item, parts } = plan;
    const { api, creator = api } = fixtures;
    const { post } = clientOf({ api: creator }, slug).endpoint(endpoint);
    // Without `creator`, which would otherwise create what the record belongs to as well.
    const parent = await parts.parent?.({ api });
    const body = await parts.body?.({ api });
    const args = [parent, body, await parts.options?.({ api })];
    const { data, response } = await post.withResponse(
        ...args.filter((value) => value !== undefined),
    );
    const names = parameterNames(item);
    const last = names.at(-1) ?? '';
    const parents = parent === undefined ? {} : named(names.slice(0, -1), parent);
    const own = identifierFrom({ data, response }, plan, parents);
    if (own === undefined) {
        skipTest(
            `POST ${endpoint} does not answer with the identifier of what it creates, so there is no item to test with.`,
        );
    }
    const identifier =
        names.length === 1 ? own : { ...named(names.slice(0, -1), parent), [last]: own };
    return { identifier, body, data };
}
