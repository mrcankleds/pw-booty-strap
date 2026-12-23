// The settings and the fixture for deleting what tests create.

import type { IApiDefinition } from './definition-types.ts';

/**
 * Whether what tests create is deleted afterwards, and as whom.
 *
 * @public
 */
export type TCleanUpSetting = boolean | ICleanUpSettings;

/**
 * Who deletes what tests create.
 *
 * @public
 */
export interface ICleanUpSettings {
    /**
     * The identity that deletes everything, for when those who create something may not delete it.
     * Without it, each item is deleted by the identity that created it.
     */
    readonly identity: string;
}

/**
 * The endpoints of an API whose items can be deleted.
 *
 * @typeParam TDefinition - The API's definition.
 *
 * @public
 */
export type TRemovableEndpoint<TDefinition> = TDefinition extends {
    /** The endpoints, by path. */
    readonly endpoints?: infer TEndpoints;
}
    ? {
          [TPath in keyof TEndpoints]: TEndpoints[TPath] extends {
              /** The endpoint's methods. */
              readonly methods: {
                  /** The operations behind `DELETE`. */
                  readonly delete: {
                      /** The operation that deletes one item. */
                      readonly item: string;
                  };
              };
          }
              ? TPath
              : never;
      }[keyof TEndpoints] &
          string
    : never;

/**
 * An item's identifier: its value, or every parameter of its path by name when there are several.
 *
 * @public
 */
export type TItemIdentifier = string | number | Readonly<Record<string, string | number>>;

/**
 * The `cleanUp` fixture.
 *
 * @typeParam TRegistry - The generated registry.
 *
 * @public
 */
export interface ICleanUp<TRegistry extends Readonly<Record<string, IApiDefinition>>> {
    /**
     * Has something deleted after the test that clean-up cannot see for itself, such as an item that
     * your server creates in the background.
     *
     * @remarks
     * What tests create through `api`, `apiAs` and page objects is recorded without this, and so is
     * what pages create by calling the API.
     *
     * @example
     * ```ts
     * test('an order becomes a parcel', async ({ web, api, cleanUp }) => {
     *     // The shop's server creates the parcel, so no test can see it happen.
     *     const [parcel] = await api.delivery.endpoint('/parcels').filterBy({ orderId });
     *     cleanUp.track('delivery', '/parcels', parcel.id);
     * });
     * ```
     *
     * @typeParam TSlug - The API's slug.
     * @param api - The API's name in `playwright.config.ts`.
     * @param endpoint - The endpoint's path in the schema. It must have a `DELETE` for an item.
     * @param identifier - The item's identifier.
     * @throws An `Error` when `cleanUp` is off, or the item could not be deleted with this.
     */
    readonly track: <TSlug extends keyof TRegistry & string>(
        api: TSlug,
        endpoint: TRemovableEndpoint<TRegistry[TSlug]>,
        identifier: TItemIdentifier,
    ) => void;
    /**
     * Deletes what earlier runs left behind. The first test of each worker does this already; the
     * `pw-booty-strap clean-up` command calls it, and prints what it did.
     *
     * @throws An `Error` that names each item that may still be there.
     */
    readonly leftovers: () => Promise<void>;
}
