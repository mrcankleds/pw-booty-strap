import { type ReactNode, useEffect } from 'react';
import OriginalSearchPage from '@theme-original/SearchPage';

/**
 * The page with all search results, from the search plugin. The plugin does not mark the main part
 * of its page, which lets people with a screen reader jump past the bar at the top.
 */
export default function SearchPage(): ReactNode {
    useEffect(() => {
        document.querySelector('.main-wrapper > .container')?.setAttribute('role', 'main');
    }, []);
    return <OriginalSearchPage />;
}
