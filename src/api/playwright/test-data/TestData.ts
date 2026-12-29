// What generated API tests share: the values of `test-data.ts`, and the records that they create to
// test with.

import { test } from '@playwright/test';
import { isRecord, isUnknownArray } from '../../../lib/values/index.ts';
import { allowsPermanent } from '../../../lib/settings/index.ts';
import { skipTest } from '../../../lib/skip-test.ts';
import { TAGS, type TTag } from '../../../tags.ts';
import { parameterNames } from '../../path-pattern.ts';
import type { IApiDefinition, ITestDataFixtures } from '../../types/index.ts';
import { identifierOf, removalOf } from '../clean-up/index.ts';
import { fieldsOf, pick } from '../pick.ts';
import { filterValue, listedValues, type ISearchedText } from './filters.ts';
import { OriginalValue, type IOriginalValueCalls } from './OriginalValue.ts';
import {
    Permissions,
    type IPermissionFixtures,
    type IPerson,
    type ITestIdentities,
} from './Permissions.ts';
import {
    clientOf,
    createRecord,
    named,
    type IMakeRecord,
    type IMakeRecordFixtures,
    type IRecordParts,
    type IRecordPlan,
    type TMakeTestData,
} from './records.ts';
import { merge, requireValues, skipWithout, valueOf } from './settings.ts';
import { SharedRecord, type ICreatedRecord } from './SharedRecord.ts';

/** What `test-data.ts` says about an endpoint, before it is known which endpoint that is. */
type TGivenData = Readonly<Record<string, unknown>>;

/**
 * Makes the values and records of one API's generated tests. A test for which something cannot be
 * made is skipped, with a reason that says what to add to `test-data.ts`.
 *
 * @remarks
 * The generated file names the type and the values of each operation side by side, both from the same
 * schema, so the type assertions in here only restore what `unknown` lost. The client checks what is
 * sent against the schema once more.
 *
 * The generated `data.ts` creates one. Tests of your own can use what that file exports too, such as
 * `createProduct({ api })`.
 *
 * @typeParam TName - The names of the project's identities.
 *
 * @public
 */
export class TestData<TName extends string = never> {
    /** The API. */
    readonly #definition: Pick<IApiDefinition, 'endpoints' | 'operations' | 'slug'>;
    /** `TEST_DATA` from `test-data.ts`. */
    readonly #given: TGivenData;
    /** Who may do what. */
    readonly #permissions: Permissions<TName>;
    /** How to create an item, by the path of its endpoint. */
    readonly #records = new Map<string, { readonly item: string; readonly parts: IRecordParts }>();

    /**
     * Creates the test data of an API.
     *
     * @param definition - The API.
     * @param given - `TEST_DATA` from `test-data.ts`.
     * @param identities - What `defineIdentities` returned, in a project with identities.
     */
    public constructor(
        definition: Pick<IApiDefinition, 'endpoints' | 'operations' | 'slug'>,
        given: Readonly<Record<string, unknown>>,
        identities?: ITestIdentities<TName>,
    ) {
        this.#definition = definition;
        this.#given = given;
        this.#permissions = new Permissions(definition.slug, given, identities);
    }

    /**
     * Describes a request body: the values from the schema, with those of `test-data.ts` over them.
     *
     * @typeParam TBody - The type of the body.
     * @param endpoint - The endpoint's path.
     * @param method - The method that sends it.
     * @param sample - Makes the values from the schema. Leave it out when there are none.
     * @param missing - The required fields that the schema gives no value for.
     * @returns A function that makes the body.
     */
    public body<TBody>(
        endpoint: string,
        method: 'patch' | 'post' | 'put',
        sample: () => unknown = () => undefined,
        missing: readonly string[] = [],
    ): TMakeTestData<TBody> {
        return async (fixtures) => {
            const data = this.#dataOf(endpoint);
            const made = sample();
            let own = await valueOf(data[method], fixtures);
            if (method === 'put' && own === undefined) {
                const names = [...Object.keys(fieldsOf(made)), ...missing];
                const post = await valueOf(data['post'], fixtures);
                own = post === undefined ? undefined : pick(post, ...names);
            }
            const body = merge(made, own);
            if (body === undefined) {
                this.#skipWithout(endpoint, `${method}: …`, 'The schema gives no valid body.');
            }
            const { slug } = this.#definition;
            const settingOf = (fields: string): string => `${method}: ${fields}`;
            requireValues({ slug, endpoint, missing, settingOf }, body);
            return body as TBody;
        };
    }

    /**
     * Describes the query and header parameters that a method needs.
     *
     * @typeParam TOptions - The type of the options.
     * @param endpoint - The endpoint's path.
     * @param method - The method that sends them.
     * @param sample - Makes the values from the schema.
     * @param missing - The required parameters that the schema gives no value for.
     * @returns A function that makes the options.
     */
    public options<TOptions>(
        endpoint: string,
        method: string,
        sample: () => Readonly<Record<'headers' | 'query', object>>,
        missing: readonly string[] = [],
    ): TMakeTestData<TOptions> {
        return async (fixtures) => {
            const all = this.#dataOf(endpoint)['options'];
            const own = await valueOf(isRecord(all) ? all[method] : undefined, fixtures);
            const { query, headers } = sample();
            const given = fieldsOf(own);
            const options = {
                query: { ...query, ...fieldsOf(given['query']) },
                headers: { ...headers, ...fieldsOf(given['headers']) },
            };
            const { slug } = this.#definition;
            const settingOf = (fields: string): string =>
                `options: { ${method}: { query: ${fields} } }`;
            requireValues(
                { slug, endpoint, missing, settingOf },
                { ...options.headers, ...options.query },
            );
            // A request without a header parameter has no `headers` in its type either.
            return Object.fromEntries(
                Object.entries(options).filter(([, values]) => Object.keys(values).length > 0),
            ) as TOptions;
        };
    }

    /**
     * Describes how a test gets an item of its own.
     *
     * @typeParam TIdentifier - The type of the identifier.
     * @param endpoint - The endpoint's path.
     * @param item - The path of its items.
     * @param parts - What to create the item from. Leave it out for an endpoint without a `POST`.
     * @returns A function that creates an item and gives its identifier.
     */
    public record<TIdentifier>(
        endpoint: string,
        item: string,
        parts?: IRecordParts,
    ): IMakeRecord<TIdentifier> {
        if (parts !== undefined) {
            this.#records.set(endpoint, { item, parts });
        }
        const withBody = async (
            fixtures: IMakeRecordFixtures,
        ): Promise<ICreatedRecord<TIdentifier>> => {
            if (parts !== undefined) {
                const { identifier, body } = await this.#create(
                    { endpoint, item, parts },
                    fixtures,
                );
                return { identifier: identifier as TIdentifier, body };
            }
            const own = await valueOf(this.#dataOf(endpoint)['item'], fixtures);
            return own === undefined
                ? this.#skipWithout(
                      endpoint,
                      'item: …',
                      'The schema has no POST that tests can create an item with.',
                  )
                : { identifier: own as TIdentifier };
        };
        return Object.assign(
            async (fixtures: IMakeRecordFixtures) => (await withBody(fixtures)).identifier,
            { withBody },
        );
    }

    /**
     * Gives the item in a request body its own identifier, when the body wraps the item, as JSON:API
     * does. Many servers refuse another one, whatever else is in the body.
     *
     * @typeParam TBody - The type of the body.
     * @param body - The body, such as `{ data: { type: 'books', id: 'any' } }`.
     * @param wrapper - The property that holds the item.
     * @param own - The property with the identifier.
     * @returns A new body, or the same one when the property holds no object.
     */
    public withOwnId<TBody extends object>(
        body: TBody,
        wrapper: string,
        own: Readonly<Record<string, string | number>>,
    ): TBody {
        const item = fieldsOf(body)[wrapper];
        return isRecord(item) ? { ...body, [wrapper]: { ...item, ...own } } : body;
    }

    /**
     * Describes one record for all tests of a file, which use it in turn.
     *
     * @typeParam TIdentifier - The type of its identifier.
     * @param make - Creates it, such as `createProduct`.
     * @returns The record, for a `beforeAll` hook to create.
     */
    public shared<TIdentifier>(
        make: IMakeRecord<TIdentifier> | TMakeTestData<TIdentifier>,
    ): SharedRecord<TIdentifier> {
        return new SharedRecord(
            'withBody' in make
                ? make.withBody
                : async (fixtures) => ({ identifier: await make(fixtures) }),
        );
    }

    /**
     * Describes the value of an endpoint that holds one thing, so that it can be put back.
     *
     * @param endpoint - The endpoint's path.
     * @param fields - The fields that tests change.
     * @param calls - How the value is read and written.
     * @returns The value, for a `beforeAll` hook to read and an `afterAll` hook to put back.
     */
    public original(
        endpoint: string,
        fields: readonly string[],
        calls: IOriginalValueCalls,
    ): OriginalValue {
        return new OriginalValue({ slug: this.#definition.slug, endpoint }, fields, calls);
    }

    /**
     * Creates an item and gives all of it, for a generated UI test to look for on a page.
     *
     * @param endpoint - The endpoint's path.
     * @param fixtures - The fixtures of the test.
     * @returns The item as the API reads it, or its answer to the `POST` when it cannot read one.
     */
    public async createItem(endpoint: string, fixtures: ITestDataFixtures): Promise<unknown> {
        const record = this.#records.get(endpoint);
        if (record === undefined) {
            return skipTest(
                `The generated tests of the ${this.#definition.slug} API have no way to create an item of ${endpoint}.`,
            );
        }
        const { item, parts } = record;
        const { identifier, data } = await this.#create({ endpoint, item, parts }, fixtures);
        const endpoints = fieldsOf(this.#definition.endpoints);
        const canRead = 'get' in fieldsOf(fieldsOf(endpoints[item])['methods']);
        const client = clientOf(fixtures, this.#definition.slug).endpoint(endpoint);
        return canRead && client.get !== undefined ? client.get(identifier) : data;
    }

    /**
     * Describes how a test gets what an endpoint belongs to.
     *
     * @typeParam TIdentifier - The type of the identifier.
     * @param endpoint - The endpoint's path, such as `/users/{id}/orders`.
     * @param create - Creates a parent. Leave it out when the schema has no way to.
     * @returns A function that gives the parent's identifier.
     */
    public parent<TIdentifier>(
        endpoint: string,
        create?: TMakeTestData<unknown>,
    ): TMakeTestData<TIdentifier> {
        return async (fixtures) => {
            const own = await valueOf(this.#dataOf(endpoint)['parent'], fixtures);
            if (own !== undefined) {
                return own as TIdentifier;
            }
            if (create === undefined) {
                return this.#skipWithout(
                    endpoint,
                    'parent: …',
                    'The schema has no way to create what this endpoint belongs to.',
                );
            }
            const names = parameterNames(endpoint);
            const parent = await create(fixtures);
            return (names.length === 1 ? parent : named(names, parent)) as TIdentifier;
        };
    }

    /**
     * Lists the tags of a test: those that every generated API test has, its own, and those that
     * `test-data.ts` gives the endpoint.
     *
     * @param endpoint - The endpoint's path.
     * @param own - The tags of this test.
     * @returns The tags, each once.
     */
    public tags(endpoint: string, ...own: readonly TTag[]): string[] {
        const given = this.#dataOf(endpoint)['tags'];
        const added = Array.isArray(given) ? given.map(String) : [];
        return [...new Set([TAGS.layer.api, ...own, TAGS.generated, ...added])];
    }

    /** Skips a test that `test-data.ts` lists under `skip`. Call it before each test. */
    public skipListed(): void {
        const { title } = test.info();
        for (const endpoint of Object.keys(this.#given)) {
            const skipped = this.#dataOf(endpoint)['skip'];
            const reason = isRecord(skipped) ? skipped[title] : undefined;
            if (typeof reason === 'string') {
                skipTest(reason);
            }
        }
    }

    /**
     * Skips the test unless `test-data.ts`, or else the config, allows changes that clean-up cannot
     * undo.
     *
     * @param endpoint - The endpoint's path.
     */
    public skipUnlessAllowed(endpoint: string): void {
        const own = this.#dataOf(endpoint)['allowPermanent'];
        if ((own ?? allowsPermanent(this.#definition.slug)) !== true) {
            this.#skipWithout(
                endpoint,
                'allowPermanent: true',
                'Clean-up cannot undo what this test does. In an environment that is thrown away, set `allowPermanent: true` in the `apiOptions` of your config. To allow only this endpoint:',
            );
        }
    }

    /**
     * Skips the test when `test-data.ts` gives the `parent` of an endpoint, unless changes that
     * clean-up cannot undo are allowed. A parent that the test creates is deleted with its changes.
     *
     * @param endpoint - The endpoint's path.
     */
    public skipIfParentIsShared(endpoint: string): void {
        if (this.#dataOf(endpoint)['parent'] !== undefined) {
            this.skipUnlessAllowed(endpoint);
        }
    }

    /**
     * Lists who has to be allowed to do something, for one test each.
     *
     * @param endpoint - The endpoint's path.
     * @param action - The action, as `permissions` in `test-data.ts` names it.
     * @returns The people. The default API identity is not among them: the CRUD tests run as it.
     */
    public allowed(endpoint: string, action: string): readonly IPerson<TName>[] {
        return this.#permissions.allowed(endpoint, action);
    }

    /**
     * Lists who has to be refused, for one test each: everybody whom `permissions` leaves out, and
     * those who may only use their own records.
     *
     * @param endpoint - The endpoint's path.
     * @param action - The action.
     * @returns The people.
     */
    public refused(endpoint: string, action: string): readonly IPerson<TName>[] {
        return this.#permissions.refused(endpoint, action);
    }

    /**
     * Lists who may see a list with only their own records in it, for one test each.
     *
     * @param endpoint - The endpoint's path.
     * @returns The people.
     */
    public limited(endpoint: string): readonly IPerson<TName>[] {
        return this.#permissions.limited(endpoint);
    }

    /**
     * Decides who creates the record that somebody tries something with. The test is skipped when that
     * is themselves and they may not create one.
     *
     * @typeParam TApi - The typed clients.
     * @param endpoint - The endpoint's path.
     * @param person - Who tries it.
     * @param fixtures - The fixtures of the test.
     * @returns The clients of whoever creates it.
     */
    public creatorFor<TApi>(
        endpoint: string,
        person: IPerson<TName>,
        fixtures: IPermissionFixtures<TApi, TName>,
    ): TApi {
        const { name, isOwner } = person;
        if (isOwner && !this.#permissions.mayCreate(endpoint, name)) {
            skipTest(
                `${name} may not create anything in ${endpoint}, so there is no record of their own to test with.`,
            );
        }
        return isOwner ? fixtures.apiAs(name) : fixtures.api;
    }

    /**
     * Reads the identifiers in the answer of a list.
     *
     * @param endpoint - The endpoint's path.
     * @param body - The answer.
     * @returns The identifiers as text, so that `5` and `'5'` are the same. An empty list has none.
     * @throws An `Error` when the answer is not a list, or an item has no identifier, because then it
     *   cannot be told what the list leaves out.
     */
    public listed(endpoint: string, body: unknown): readonly string[] {
        const itemPath = this.#records.get(endpoint)?.item ?? '';
        return this.#itemsIn(endpoint, body).map((item, index) => {
            const identifier = identifierOf(item, itemPath);
            if (identifier === undefined) {
                throw new Error(
                    `Item ${String(index + 1)} in the answer to GET ${endpoint} has no identifier, so this test cannot tell which record it is.`,
                );
            }
            return String(identifier);
        });
    }

    /**
     * Skips the test when even the default API identity does not find a record in a list, because
     * then it proves nothing that somebody else does not find it.
     *
     * @param endpoint - The endpoint's path.
     * @param body - The answer that the default API identity got.
     * @param identifier - The identifier of the record.
     */
    public skipUnlessListed(endpoint: string, body: unknown, identifier: unknown): void {
        if (!this.listed(endpoint, body).includes(String(identifier))) {
            skipTest(
                `GET ${endpoint} does not show the new record to the default API identity either. It may be on another page, so this test cannot tell whether it is left out.`,
            );
        }
    }

    /**
     * Takes the value of a record to filter a list by. The test is skipped when the record has none,
     * or when no other record in the list has another one, because then it would prove nothing.
     *
     * @typeParam TRecord - The type of the record.
     * @typeParam TField - The name of the field.
     * @param endpoint - The endpoint's path.
     * @param field - The field, whose name the query parameter has too.
     * @param record - The record.
     * @param everything - The answer of the list without the filter.
     * @returns The value.
     */
    public filterValue<TRecord, TField extends keyof NonNullable<TRecord> & string>(
        endpoint: string,
        field: TField,
        record: TRecord,
        everything: unknown,
    ): NonNullable<NonNullable<TRecord>[TField]> {
        const value = filterValue({ endpoint, field }, record, this.#itemsIn(endpoint, everything));
        return value as NonNullable<NonNullable<TRecord>[TField]>;
    }

    /**
     * Lists the values that a field has in the answer of a list, each once.
     *
     * @param endpoint - The endpoint's path.
     * @param field - The field.
     * @param body - The answer.
     * @param search - The text that was searched for, when the API may also give records that only
     *   contain it. A value that contains it is given as the text itself.
     * @returns The values: only the one that was asked for when the filter works, and none for an
     *   empty list.
     * @throws An `Error` when the answer is not a list.
     */
    public listedValues(
        endpoint: string,
        field: string,
        body: unknown,
        search?: ISearchedText,
    ): readonly unknown[] {
        return listedValues(field, this.#itemsIn(endpoint, body), search?.containing);
    }

    /**
     * Skips the test when the API answers `409` to a value at a limit, because another record has the
     * value already. There are only a few texts of one character, for example.
     *
     * @param status - The status of the answer.
     */
    public skipIfTaken(status: number): void {
        if (status === 409) {
            skipTest(
                'The API answered 409: another record has this value already, so this test cannot tell whether the value is accepted.',
            );
        }
    }

    /**
     * Finds the items in the answer of a list.
     *
     * @param endpoint - The endpoint's path.
     * @param body - The answer.
     * @returns The items.
     * @throws An `Error` when the answer is not a list.
     */
    #itemsIn(endpoint: string, body: unknown): readonly unknown[] {
        const { list } = fieldsOf(fieldsOf(this.#definition.endpoints)[endpoint]);
        const { key } = fieldsOf(list);
        const items = typeof key === 'string' ? fieldsOf(body)[key] : body;
        if (!isUnknownArray(items)) {
            const place = typeof key === 'string' ? ` in \`${key}\`` : '';
            throw new Error(
                `GET ${endpoint} should answer with a list${place}, as its schema says, but it did not.`,
            );
        }
        return items;
    }

    /**
     * Reads what `test-data.ts` says about an endpoint.
     *
     * @param endpoint - The endpoint's path.
     * @returns Its settings, or none.
     */
    #dataOf(endpoint: string): TGivenData {
        return fieldsOf(this.#given[endpoint]);
    }

    /**
     * Skips the running test because `test-data.ts` lacks something.
     *
     * @param endpoint - The endpoint's path.
     * @param setting - What to add for the endpoint.
     * @param reason - Why it is needed.
     */
    #skipWithout(endpoint: string, setting: string, reason: string): never {
        skipWithout(this.#definition.slug, endpoint, setting, reason);
    }

    /**
     * Creates an item through the API. The test is skipped when clean-up could not delete it, unless
     * that is allowed.
     *
     * @param plan - What to create, and where.
     * @param fixtures - The fixtures of the test.
     * @returns What {@link createRecord} gives.
     */
    async #create(
        plan: Omit<IRecordPlan, 'slug'>,
        fixtures: IMakeRecordFixtures,
    ): ReturnType<typeof createRecord> {
        if (removalOf(this.#definition, plan.endpoint) === undefined) {
            this.skipUnlessAllowed(plan.endpoint);
        }
        return createRecord({ ...plan, slug: this.#definition.slug }, fixtures);
    }
}
