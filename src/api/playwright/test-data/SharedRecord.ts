// One record for all tests of a generated file.

import { deferOutcome } from '../../../lib/skip-test.ts';
import type { ITestDataFixtures } from '../../types/index.ts';
import { fieldsOf } from '../pick.ts';

/**
 * A record that was created for tests.
 *
 * @typeParam TIdentifier - The type of its identifier.
 *
 * @public
 */
export interface ICreatedRecord<TIdentifier> {
    /** Its identifier: an object when its path has several. */
    readonly identifier: TIdentifier;
    /** The body that it was created from, or `undefined` when it was there before. */
    readonly body?: unknown;
}

/**
 * One record that the tests of a file use in turn. A `beforeAll` hook creates it, so it is there
 * whichever tests run. After a test fails, Playwright runs the hook again, and the next test gets a new
 * record.
 *
 * @remarks
 * When it cannot be created, only the tests that ask for it are skipped, or fail with the reason.
 *
 * @example
 * ```ts
 * const product = DATA.shared(createProduct);
 * test.beforeAll(async ({ api }) => product.create({ api }));
 *
 * test('reads a product', async ({ api }) => {
 *     await api.shop.endpoint('/products').get(product.id());
 * });
 * ```
 *
 * @typeParam TIdentifier - The type of its identifier.
 *
 * @public
 */
export class SharedRecord<TIdentifier> {
    /** Creates a record. */
    readonly #make: (fixtures: ITestDataFixtures) => Promise<ICreatedRecord<TIdentifier>>;
    /** Gives the record, or says why there is none. */
    #record: (() => ICreatedRecord<TIdentifier>) | undefined;

    /**
     * Describes the record.
     *
     * @param make - Creates it.
     */
    public constructor(
        make: (fixtures: ITestDataFixtures) => Promise<ICreatedRecord<TIdentifier>>,
    ) {
        this.#make = make;
    }

    /**
     * Creates the record. Call it in a `beforeAll` hook.
     *
     * @param fixtures - The fixtures of the hook.
     */
    public async create(fixtures: ITestDataFixtures): Promise<void> {
        this.#record = await deferOutcome(async () => this.#make(fixtures));
    }

    /**
     * Gives the record's identifier.
     *
     * @returns The identifier.
     * @throws The error that creating the record ended with.
     */
    public id(): TIdentifier {
        return this.#created().identifier;
    }

    /**
     * Gives the body that the record was created from.
     *
     * @param wrapper - The property that holds the item, for a body such as `{ data: { … } }`.
     * @returns The body, or only what is in that property.
     * @throws The error that creating the record ended with.
     */
    public body(wrapper?: string): unknown {
        const { body } = this.#created();
        return wrapper === undefined ? body : fieldsOf(body)[wrapper];
    }

    /**
     * Gives the record.
     *
     * @returns The record.
     * @throws An `Error` when no hook has created it.
     */
    #created(): ICreatedRecord<TIdentifier> {
        if (this.#record === undefined) {
            throw new Error(
                'Create the shared record in a `beforeAll` hook, with `create({ api })`.',
            );
        }
        return this.#record();
    }
}
