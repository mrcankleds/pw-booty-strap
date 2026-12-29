// The tables with changes to a body that the tests of one file run through.

import { quote } from '../../../../../generate/index.ts';
import type { IGeneratedTest, ITestTable, TTableKind } from './generated-test.ts';

/** What the comment above a table says. */
const COMMENTS: Readonly<Record<TTableKind, string>> = {
    ACCEPTED: 'Values at a limit of the schema, which the API has to accept.',
    BROKEN: 'Values that each break one rule of the schema.',
    MISSING: 'Required fields, left out one at a time.',
};

/** A table as the file writes it: once, whatever the number of methods with the same rows. */
interface IWrittenTable extends Pick<ITestTable, 'kind' | 'rows'> {
    /** The methods whose body it changes. */
    readonly methods: Set<string>;
}

/**
 * Lists the tables that a test runs through, for each method that it tests.
 *
 * @param test - The test.
 * @returns The tables, or none for a test that runs once.
 */
function tablesOf(test: IGeneratedTest): readonly ITestTable[] {
    const { title, twin } = test;
    const own = typeof title === 'object' && 'tables' in title ? title.tables : [];
    return twin === undefined ? own : [...own, ...tablesOf(twin)];
}

/**
 * Tells tables apart.
 *
 * @param table - The table.
 * @returns The same text for two tables with the same rows.
 */
function keyOf(table: ITestTable): string {
    return `${table.kind} ${JSON.stringify([...table.rows])}`;
}

/**
 * Names the tables of a file, and writes each once.
 *
 * @internal
 */
export class FileTables {
    /** The tables by what tells them apart, in the order in which the tests need them. */
    readonly #tables = new Map<string, IWrittenTable>();

    /**
     * Collects the tables.
     *
     * @param tests - The tests of the file.
     */
    public constructor(tests: readonly IGeneratedTest[]) {
        for (const table of tests.flatMap(tablesOf)) {
            const key = keyOf(table);
            const { kind, rows } = table;
            const written = this.#tables.get(key) ?? { kind, rows, methods: new Set() };
            written.methods.add(table.method);
            this.#tables.set(key, written);
        }
    }

    /**
     * Writes the constants of the file.
     *
     * @returns The lines, with an empty one after each table.
     */
    public lines(): readonly string[] {
        return [...this.#tables.values()].flatMap((table) => [
            `/** ${COMMENTS[table.kind]} */`,
            `const ${this.#nameOf(table)} = {`,
            ...[...table.rows].map(([name, change]) => `    ${quote(name)}: ${change},`),
            '};',
            '',
        ]);
    }

    /**
     * Writes the rows of several tables as one value.
     *
     * @param tables - The tables.
     * @returns The name of the only one, or an object with the rows of all.
     */
    public valueOf(tables: readonly ITestTable[]): string {
        const names = tables
            .map((table) => this.#tables.get(keyOf(table)))
            .filter((table) => table !== undefined)
            .map((table) => this.#nameOf(table));
        const [only = '{}'] = names;
        return names.length > 1 ? `{ ${names.map((name) => `...${name}`).join(', ')} }` : only;
    }

    /**
     * Names the constant of a table.
     *
     * @param table - The table.
     * @returns What it holds, such as `BROKEN`. When the methods of the file need different ones, their
     *   names follow, such as `BROKEN_BY_POST_AND_PUT`.
     */
    #nameOf(table: IWrittenTable): string {
        const { kind, methods } = table;
        const isOnly = [...this.#tables.values()].every(
            (other) => other === table || other.kind !== kind,
        );
        return isOnly ? kind : `${kind}_BY_${[...methods].join('_AND_')}`;
    }
}
