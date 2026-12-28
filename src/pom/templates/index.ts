/**
 * What page objects are made with: {@link BasePage} to extend, and {@link definePage} to describe a page.
 *
 * @packageDocumentation
 */

export { BasePage, type TBasePageArgs } from './BasePage.ts';
export { definePage } from './define-page.ts';
export type {
    IConfiguredPage,
    IDefinedPageMark,
    IPageConfig,
    IPageConfigChecks,
    IPageEndpointCheck,
    TDefinedPage,
    TDefinedPageClass,
    TDefinedPageOptions,
    TIsDefinedPage,
    TNoSections,
    TPageConfigApi,
    TPageConfigArgument,
    TPageName,
    TPageSection,
    TPageSectionInstances,
    TPageSections,
    TSectionComponent,
} from './types.ts';
