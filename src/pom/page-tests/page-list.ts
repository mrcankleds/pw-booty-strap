// Finds where a page gets its data from, before the page is opened.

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
    /** Where its answer holds the items, or `undefined` when only the answer can tell. */
    readonly list: IEndpointList | undefined;
}

/**
 * Takes the path out of an address, because the browser may see the API somewhere else.
 *
 * @param address - What `dataFrom` in `page-data.ts` says, such as `/api/products?page=1`.
 * @returns The path, such as `/api/products`.
 */
function pathOf(address: string): string {
    const path = address.replace(/^[a-z][a-z\d+.-]*:\/\/[^/?#]*/iu, '').replace(/[?#].*$/u, '');
    return `/${path.replace(/^(?:\.?\/)+/u, '')}`;
}

/**
 * Finds the endpoint that a page asks for its data.
 *
 * @param pageClass - The class of the page object.
 * @param dataFrom - What `page-data.ts` says. It goes before the endpoint of the class.
 * @returns The endpoint, or `undefined` when neither names one.
 *
 * @internal
 */
export function endpointOf(pageClass: object, dataFrom: string | undefined): string | undefined {
    return dataFrom === undefined ? pageConfigOf(pageClass)?.endpoint : pathOf(dataFrom);
}

/**
 * Finds the list that the endpoint of a page answers with.
 *
 * @param page - The browser page, which knows the APIs of the project.
 * @param pageClass - The class of the page object.
 * @param dataFrom - What `page-data.ts` says. It goes before the endpoint of the class.
 * @returns The list, or `undefined` for a page without one.
 *
 * @internal
 */
export function listOf(
    page: Page,
    pageClass: object,
    dataFrom: string | undefined,
): IPageList | undefined {
    const { api } = pageConfigOf(pageClass) ?? {};
    const endpoint = endpointOf(pageClass, dataFrom);
    if (endpoint === undefined) {
        return undefined;
    }
    if (dataFrom !== undefined) {
        return { endpoint, list: undefined };
    }
    if (api === undefined) {
        return undefined;
    }
    const { definition } = resolveApi(page, api);
    const endpoints: Readonly<Record<string, IEndpoint>> | undefined = definition.endpoints;
    const list = endpoints?.[endpoint]?.list;
    return list === undefined ? undefined : { endpoint, list };
}
