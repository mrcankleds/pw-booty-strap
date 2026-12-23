// Creates the records that tests work with, through the API.

import { isRecord } from '../../../lib/is-record.ts';
import { skipTest } from '../../../lib/skip-test.ts';
import { parameterNames } from '../../path-pattern.ts';
import type { IApiDefinition, ITestDataFixtures } from '../../types/index.ts';
import { identifierOf } from '../clean-up/index.ts';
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
}

/** A method of an endpoint, as far as creating a record needs it. */
interface IPostMethod {
    /** Sends the request and gives the response too. */
    readonly withResponse: (
        ...args: readonly unknown[]
    ) => Promise<{ readonly data: unknown; readonly response: Response }>;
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
 * Reads the identifier from the last part of a `Location` header.
 *
 * @param response - The response to a `POST`.
 * @returns The identifier, or `undefined` without the header.
 */
function locatedIdentifier(response: Response): string | undefined {
    const location = response.headers.get('location');
    const path = location === null ? '' : new URL(location, 'http://localhost').pathname;
    const last = path.split('/').findLast((segment) => segment !== '');
    return last === undefined ? undefined : decodeURIComponent(last);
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
    const own = identifierOf(data, last) ?? locatedIdentifier(response);
    if (own === undefined) {
        skipTest(
            `POST ${endpoint} does not answer with the identifier of what it creates, so there is no item to test with.`,
        );
    }
    const identifier =
        names.length === 1 ? own : { ...named(names.slice(0, -1), parent), [last]: own };
    return { identifier, body, data };
}
