import { isRecord } from '../../../../lib/values/index.ts';
import { allowsPermanent } from '../../../../lib/settings/index.ts';
import { skipTest } from '../../../../lib/skip-test.ts';
import type { TTag } from '../../../../tags.ts';
import type {
    IGraphqlAnswer,
    IGraphqlArgsFixtures,
    IGraphqlDefinition,
    IGraphqlObject,
    IGraphqlSchema,
    IGraphqlUndo,
    ITestDataFixtures,
    TGraphqlArgs,
} from '../../../types/index.ts';
import { fieldsOf } from '../../pick.ts';
import { Permissions, type IPerson, type ITestIdentities } from '../Permissions.ts';
import { skipIfListed, testTags, valueOf } from '../settings.ts';
import { keptOut, problemsIn, wasInvalid } from './refusals.ts';

/** The one thing that people can do with a query or a mutation. */
const USE = 'use';

/**
 * The names of the queries or the mutations of a schema.
 *
 * @typeParam TSchema - The types of the schema.
 * @typeParam TOf - Which of the two.
 *
 * @public
 */
export type TGraphqlNames<
    TSchema extends IGraphqlSchema,
    TOf extends keyof IGraphqlSchema,
> = TSchema[TOf] extends infer TType extends IGraphqlObject
    ? Extract<keyof TType['fields'], string>
    : never;

/**
 * The arguments of a query or a mutation of a schema.
 *
 * @typeParam TSchema - The types of the schema.
 * @typeParam TOf - Which of the two.
 * @typeParam TName - Its name.
 *
 * @public
 */
export type TGraphqlArgsOf<
    TSchema extends IGraphqlSchema,
    TOf extends keyof IGraphqlSchema,
    TName,
> = TSchema[TOf] extends infer TType extends IGraphqlObject
    ? TName extends keyof TType['fields']
        ? TGraphqlArgs<TType['fields'][TName]>
        : never
    : never;

/**
 * Puts the user's arguments over those from the schema, also inside an input.
 *
 * @param sample - The arguments from the schema.
 * @param own - The user's arguments.
 * @returns Both.
 */
function mergeDeep(sample: unknown, own: unknown): unknown {
    if (!isRecord(sample) || !isRecord(own)) {
        return own ?? sample;
    }
    const merged = Object.entries(own).map(([name, value]) => [
        name,
        mergeDeep(sample[name], value),
    ]);
    return { ...sample, ...Object.fromEntries(merged) };
}

/**
 * Reads a value inside others.
 *
 * @param values - The values.
 * @param path - Where it is, such as `input.productId`.
 * @returns The value, or `undefined`.
 */
function valueAt(values: unknown, path: string): unknown {
    return path.split('.').reduce<unknown>((value, name) => fieldsOf(value)[name], values);
}

/**
 * Builds the objects around a value.
 *
 * @param path - Where the value goes, such as `input.productId`.
 * @param value - The value.
 * @returns The outermost object.
 */
function nested(path: string, value: unknown): unknown {
    return path
        .split('.')
        .toReversed()
        .reduce((inner, name) => ({ [name]: inner }), value);
}

/**
 * Finds the identifier in an answer: its own `id`, or that of the first object in it that has one.
 *
 * @param answer - The answer.
 * @returns The identifier, or `undefined`.
 */
function identifierIn(answer: unknown): string | undefined {
    const { id, ...others } = fieldsOf(answer);
    if (typeof id === 'string' || typeof id === 'number') {
        return String(id);
    }
    return Object.values(others)
        .filter(isRecord)
        .map(identifierIn)
        .find((found) => found !== undefined);
}

/**
 * Makes the values that the generated tests of a GraphQL API use, with those of `test-data.ts` over
 * them, and takes back what the tests changed.
 *
 * @typeParam TSchema - The types of the API's schema.
 * @typeParam TName - The names of the project's identities.
 *
 * @public
 */
export class GraphqlTestData<TSchema extends IGraphqlSchema, TName extends string = never> {
    /** The API's slug. */
    readonly #slug: string;
    /** `TEST_DATA` from `test-data.ts`. */
    readonly #given: unknown;
    /** Who may use what, for the queries and the mutations. */
    readonly #permissions: Readonly<Record<keyof IGraphqlSchema, Permissions<TName>>>;
    /** What to do when the test ends, last one first. */
    #jobs: (() => unknown)[] = [];

    /**
     * Prepares the values.
     *
     * @param definition - The API's definition.
     * @param given - `TEST_DATA` from `test-data.ts`.
     * @param identities - The project's identities, if it has any.
     */
    public constructor(
        definition: IGraphqlDefinition<string, TSchema>,
        given: object,
        identities?: ITestIdentities<TName>,
    ) {
        this.#slug = definition.slug;
        this.#given = given;
        const permissionsOf = (kind: keyof IGraphqlSchema): Permissions<TName> =>
            new Permissions(
                definition.slug,
                Object.fromEntries(
                    Object.entries(fieldsOf(fieldsOf(given)[kind])).map(([field, data]) => {
                        const { permissions } = fieldsOf(data);
                        return [
                            field,
                            permissions === undefined
                                ? {}
                                : { permissions: { [USE]: permissions } },
                        ];
                    }),
                ),
                identities,
            );
        this.#permissions = {
            query: permissionsOf('query'),
            mutation: permissionsOf('mutation'),
        };
    }

    /**
     * Lists the tags of a test: those that every generated API test has, its own, and those that
     * `test-data.ts` gives.
     *
     * @param kind - Whether it is of a query or a mutation.
     * @param field - Its name.
     * @param own - The tags of this test.
     * @returns The tags, each once.
     */
    public tags(kind: keyof IGraphqlSchema, field: string, ...own: readonly TTag[]): string[] {
        return testTags(this.#dataOf(kind, field)['tags'], own);
    }

    /** Skips a test that `test-data.ts` lists under `skip`. Call it before each test. */
    public skipListed(): void {
        const given = fieldsOf(this.#given);
        for (const kind of ['query', 'mutation']) {
            skipIfListed(Object.values(fieldsOf(given[kind])));
        }
    }

    /**
     * Skips the test of a mutation when nothing takes back what it does, unless `test-data.ts` or the
     * config allows that.
     *
     * @param field - The mutation.
     */
    public skipUnlessUndone(field: string & TGraphqlNames<TSchema, 'mutation'>): void {
        const name: string = field;
        const { undo, allowPermanent } = this.#dataOf('mutation', name);
        if (undo === undefined && (allowPermanent ?? allowsPermanent(this.#slug)) !== true) {
            skipTest(
                `The schema does not say which mutation takes back what this one does. Add \`mutation: { ${name}: { undo: async ({ api, id }) => … } }\` to test-data.ts of the ${this.#slug} API, or \`undo: false\` when there is nothing to take back.`,
            );
        }
    }

    /**
     * Makes the arguments of a query or a mutation.
     *
     * @typeParam TOf - Which of the two.
     * @typeParam TField - Its name.
     * @param kind - Which of the two.
     * @param field - Its name.
     * @param sample - Makes the arguments that the schema says enough about.
     * @param needs - The required ones that it does not, each with a function that finds one, if there
     *   is a way.
     * @returns A function that makes them for a test. It skips the test when one is missing.
     */
    public args<
        const TOf extends keyof IGraphqlSchema,
        const TField extends string & TGraphqlNames<TSchema, TOf>,
    >(
        kind: TOf,
        field: TField,
        sample: () => object,
        needs: Readonly<
            Record<string, ((fixtures: ITestDataFixtures) => Promise<unknown>) | undefined>
        > = {},
    ): (fixtures: ITestDataFixtures) => Promise<TGraphqlArgsOf<TSchema, TOf, TField>> {
        const name: string = field;
        return async (fixtures) => {
            const given: IGraphqlArgsFixtures = {
                ...fixtures,
                after: (job) => {
                    this.#jobs.push(job);
                },
            };
            const own = await valueOf(this.#dataOf(kind, field)['args'], given);
            let args = mergeDeep(sample(), own);
            for (const [path, find] of Object.entries(needs)) {
                if (valueAt(args, path) === undefined) {
                    args = mergeDeep(args, nested(path, await find?.(fixtures)));
                }
            }
            const missing = Object.keys(needs).filter((path) => valueAt(args, path) === undefined);
            if (missing.length > 0) {
                skipTest(
                    `The tests found no value for ${missing.join(' or ')}. Add \`${kind}: { ${name}: { args: … } }\` with it to test-data.ts of the ${this.#slug} API.`,
                );
            }
            // The generator made the sample from the schema, and the compiler checks `test-data.ts`.
            return args as TGraphqlArgsOf<TSchema, TOf, TField>;
        };
    }

    /**
     * Notes what a mutation did, so that {@link tidyUp} takes it back. It does nothing when the mutation
     * was refused.
     *
     * @param field - The mutation.
     * @param answer - What it gave.
     * @param fixtures - The typed clients.
     */
    public takeBack(
        field: string & TGraphqlNames<TSchema, 'mutation'>,
        answer: unknown,
        fixtures: ITestDataFixtures,
    ): void {
        const name: string = field;
        const { undo } = this.#dataOf('mutation', name);
        if (typeof undo !== 'function' || answer === undefined || answer === null) {
            return;
        }
        const id = identifierIn(answer);
        const created: IGraphqlUndo = {
            ...fixtures,
            answer,
            get id() {
                if (id === undefined) {
                    throw new Error(
                        `The answer of ${name} has no \`id\`. Use \`answer\` in its \`undo\` instead.`,
                    );
                }
                return id;
            },
        };
        this.#jobs.push((): unknown => Reflect.apply(undo, undefined, [created]));
    }

    /** Takes back what the test did, last change first. Call it after each test. */
    public async tidyUp(): Promise<void> {
        const jobs = this.#jobs.toReversed();
        this.#jobs = [];
        const failures: unknown[] = [];
        for (const job of jobs) {
            try {
                await job();
            } catch (error: unknown) {
                failures.push(error);
            }
        }
        if (failures.length > 0) {
            throw new AggregateError(
                failures,
                `The ${this.#slug} API may still have what this test created: ${failures.map(String).join('; ')}`,
            );
        }
    }

    /**
     * Lists who has to be allowed to use something, without the default API identity, which the other
     * tests run as.
     *
     * @param kind - Whether it is a query or a mutation.
     * @param field - Its name.
     * @returns The people, or none without `permissions`.
     */
    public allowed(kind: keyof IGraphqlSchema, field: string): readonly IPerson<TName>[] {
        return this.#permissions[kind].allowed(field, USE);
    }

    /**
     * Lists who has to be refused: every identity that `permissions` does not name.
     *
     * @param kind - Whether it is a query or a mutation.
     * @param field - Its name.
     * @returns The people, or none without `permissions`.
     */
    public refused(kind: keyof IGraphqlSchema, field: string): readonly IPerson<TName>[] {
        return this.#permissions[kind].refused(field, USE);
    }

    /**
     * Whether something needs a sign-in, which only `permissions` can say.
     *
     * @param kind - Whether it is a query or a mutation.
     * @param field - Its name.
     * @returns `true` when it has `permissions`.
     */
    public needsSignIn(kind: keyof IGraphqlSchema, field: string): boolean {
        return this.#dataOf(kind, field)['permissions'] !== undefined;
    }

    /**
     * Whether the API kept somebody out: with a `401` or `403`, or an error that says so.
     *
     * @param answer - The answer.
     * @returns `true` when it was refused for who asked.
     */
    public keptOut(answer: IGraphqlAnswer): boolean {
        return keptOut(answer);
    }

    /**
     * Whether the API refused what was asked for.
     *
     * @param answer - The answer.
     * @returns `true` when it was refused for its arguments.
     */
    public wasInvalid(answer: IGraphqlAnswer): boolean {
        return wasInvalid(answer);
    }

    /**
     * Lists what went wrong, without the messages, which can quote values.
     *
     * @param answer - The answer.
     * @returns The code of each error.
     */
    public problems(answer: IGraphqlAnswer): readonly string[] {
        return problemsIn(answer);
    }

    /**
     * Reads what `test-data.ts` says about a query or a mutation.
     *
     * @param kind - Which of the two.
     * @param field - Its name.
     * @returns The settings.
     */
    #dataOf(kind: keyof IGraphqlSchema, field: string): Readonly<Record<string, unknown>> {
        return fieldsOf(fieldsOf(fieldsOf(this.#given)[kind])[field]);
    }
}
