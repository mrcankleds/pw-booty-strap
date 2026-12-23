import { API_TESTING_PAGES } from './api-testing.ts';
import { AUTHENTICATION_PAGES } from './authentication.ts';
import { CONFIGURATION_PAGES } from './configuration.ts';
import type { IPageDefinition } from './definitions.ts';
import { pageObjectPages } from './page-objects.ts';

/**
 * Every page definition, in sidebar order.
 *
 * @param sources - The source files that declare the documented exports.
 * @returns The definitions.
 */
export const definePages = (sources: Iterable<string>): readonly IPageDefinition[] => [
    ...CONFIGURATION_PAGES,
    ...pageObjectPages(sources),
    ...API_TESTING_PAGES,
    ...AUTHENTICATION_PAGES,
];
