import { type ReactNode, useEffect } from 'react';
import { translate } from '@docusaurus/Translate';
import OriginalSearchBar from '@theme-original/SearchBar';

/** Tells screen readers which part of the box below the search is the list of results. */
const nameResults = ({ target }: Event): void => {
    if (!(target instanceof Element)) {
        return;
    }
    const box = document.getElementById(target.getAttribute('aria-owns') ?? '');
    const list = box?.querySelector('[class*="suggestions_"]');
    if (box && list) {
        list.id = `${box.id}-results`;
        list.setAttribute('role', 'listbox');
        list.setAttribute('aria-label', translate({ message: 'Results' }));
    }
    box?.removeAttribute('role');
    target.setAttribute('aria-controls', (list ?? box)?.id ?? '');
};

/**
 * The search in the top bar, from the search plugin. The plugin calls its whole box a list, also the
 * link below the results and the words "No results", which are not in the list.
 */
export default function SearchBar(): ReactNode {
    useEffect(() => {
        document.addEventListener('autocomplete:updated', nameResults);
        return () => {
            document.removeEventListener('autocomplete:updated', nameResults);
        };
    }, []);
    return <OriginalSearchBar />;
}
