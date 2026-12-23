import type { NavigationItem } from 'typedoc-plugin-markdown';
import type { IReferencePage, ISection } from '../pages/index.ts';

/** Finds a sidebar category among its siblings, adding it when it is missing. */
const childrenOf = (siblings: NavigationItem[], title: string): NavigationItem[] => {
    const existing = siblings.find((item) => item.title === title);
    const category = existing ?? { title };
    if (!existing) {
        siblings.push(category);
    }
    category.children ??= [];
    return category.children;
};

/**
 * Builds the sidebar: a category for each section, linked to its index page.
 *
 * @param sections - The sections with the address of each index page, in order.
 * @param pages - The pages, in order.
 * @param urlOf - Finds a page's address.
 * @returns The outermost categories.
 */
export function buildNavigation(
    sections: readonly (ISection & { readonly url: string })[],
    pages: readonly IReferencePage[],
    urlOf: (page: IReferencePage) => string,
): NavigationItem[] {
    const root: NavigationItem[] = sections.map(({ title, url }) => ({ title, path: url }));
    for (const page of pages) {
        const siblings = page.definition.section.reduce(childrenOf, root);
        siblings.push({ title: page.definition.label, path: urlOf(page) });
    }
    return root;
}
