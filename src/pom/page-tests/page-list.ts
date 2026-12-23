// Finds the list that a page shows, before the page is opened.

import type { Page } from '@playwright/test';
import { resolveApi } from '../../api/playwright/page-registry.ts';
import type { IEndpoint, IEndpointList } from '../../api/types/index.ts';
import { pageConfigOf } from '../templates/define-page.ts';

/**
 * The list that a page asks its API for.
 *
 * @internal
 */
export interface IPageList {
    /** The endpoint. */
    readonly endpoint: string;
    /** Where its answer holds the items. */
    readonly list: IEndpointList;
}

/**
 * Finds the list that a page object's endpoint answers with.
 *
 * @param page - The browser page, which knows the APIs of the project.
 * @param pageClass - The class of the page object.
 * @returns The list, or `undefined` for a page without one.
 *
 * @internal
 */
export function listOf(page: Page, pageClass: object): IPageList | undefined {
    const { api, endpoint } = pageConfigOf(pageClass) ?? {};
    if (api === undefined || endpoint === undefined) {
        return undefined;
    }
    const { definition } = resolveApi(page, api);
    const endpoints: Readonly<Record<string, IEndpoint>> | undefined = definition.endpoints;
    const list = endpoints?.[endpoint]?.list;
    return list === undefined ? undefined : { endpoint, list };
}
