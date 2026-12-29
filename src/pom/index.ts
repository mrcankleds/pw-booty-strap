/**
 * Page-object base classes for Playwright Test, published as `pw-booty-strap/pom`.
 *
 * @remarks
 * Requires `@playwright/test` as a peer dependency. Start with {@link BasePage}, add
 * {@link BaseComponent} for reusable regions, and use {@link BaseLocator} for single elements.
 *
 * @packageDocumentation
 */

// Each folder lists its own public names in its `index.ts`, and they are passed on from here. A name that
// goes missing or appears by accident fails `src/package/public-names.test.ts`, which lists them all.
export * from './accessibility/index.ts';
export * from './atoms/index.ts';
export * from './fixtures/index.ts';
export * from './lighthouse/index.ts';
export * from './molecules/index.ts';
export * from './organisms/index.ts';
export * from './page-tests/index.ts';
export * from './templates/index.ts';
export { BaseLocator } from './BaseLocator.ts';
export { within } from './base/within.ts';

// These two folders also hold what only the components of this package use, so their public names are
// listed here.
export {
    BaseComponent,
    defineComponent,
    ExpandableComponent,
    ExpandableItemsComponent,
    OpenableComponent,
} from './base/index.ts';
export type {
    TBaseComponentArgs,
    TComponentName,
    TDefinedComponent,
    TFreeNames,
    TNotUnion,
    TPart,
    TPartFactory,
    TPartInstances,
    TPartOf,
    TParts,
    TDefinedComponentClass,
    IElementsConfig,
    TConfigDefinitions,
    TConfigElements,
    TInferableConfig,
    IExpandableItem,
    TConfigItemName,
    TConfigItems,
    TItemLocators,
    TInferableDefinitions,
    TActionOptions,
    TAssertionOptions,
    TDefinitionMaps,
    TUnknownOption,
    TUnnamedConfig,
    TRootOnly,
    IContentPartsConfig,
    TPartLocators,
} from './base/index.ts';
export {
    ApiClient,
    NetworkUtility,
    NetworkMockUtility,
    NetworkWaitUtility,
} from './utilities/index.ts';
export type {
    IBasePageOptions,
    IStandardUtilities,
    IWaitForResponseOptions,
    TPageApi,
} from './utilities/index.ts';
