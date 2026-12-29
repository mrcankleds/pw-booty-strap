import type { ReactNode } from 'react';
import { translate } from '@docusaurus/Translate';

/**
 * The button that brings the menu back. The one of Docusaurus is not a real button, and also opens
 * the menu when somebody only passes it with the Tab key.
 */
export default function ExpandButton({
    toggleSidebar,
}: {
    readonly toggleSidebar: () => void;
}): ReactNode {
    const name = translate({
        id: 'theme.docs.sidebar.expandButtonTitle',
        message: 'Expand sidebar',
    });
    return (
        <button
            type="button"
            className="sidebar-expand"
            title={name}
            aria-label={name}
            onClick={toggleSidebar}
        />
    );
}
