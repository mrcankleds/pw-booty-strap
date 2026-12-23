import type { Locator } from '@playwright/test';
import type { TPartDefinition, TRoleDefinitions } from '../../atoms/types.ts';
import type {
    IElementsConfig,
    TConfigElements,
    TConfigItems,
    TItemLocators,
} from '../../base/index.ts';

/**
 * Configuration used to construct a table.
 *
 * @remarks
 * `columns` is always required. `rows` and `elements` are optional.
 *
 * @public
 */
export interface ITableConfig extends IElementsConfig {
    /**
     * The columns. A string is the exact accessible name of a `columnheader` in the table,
     * and a regular expression matches part of it.
     * A raw locator or `(root) => Locator` is also accepted. Required: there is no default.
     */
    readonly columns: TRoleDefinitions;
    /**
     * The data rows. Defaults to every `row` that holds no `columnheader` and is not in a `<thead>`.
     * Set it when the table has other rows too, such as filters below the header or a total.
     * Accepts a raw locator or a `(root) => Locator` resolver. Optional.
     */
    readonly rows?: TPartDefinition;
}

/**
 * Raw locators exposed by a configured table: the data rows, each column header as
 * `<name>Column`, and each extra element by name.
 *
 * @typeParam TConfig - The table configuration.
 * @public
 */
export type TTableLocators<TConfig extends ITableConfig> = Readonly<{
    /** The data rows: `rows` if it is configured, otherwise every `row` that holds no `columnheader`. */
    rows: Locator;
}> &
    TItemLocators<TConfigItems<TConfig, 'columns'>, 'Column', TConfigElements<TConfig>>;
