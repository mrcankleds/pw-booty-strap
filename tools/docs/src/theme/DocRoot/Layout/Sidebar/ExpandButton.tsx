import type { ReactNode } from 'react';

/** What the button does, for the mouse and for screen readers. */
const NAME = 'Expand sidebar';

/**
 * The button that brings the menu back. The one of Docusaurus is not a real button, and also opens
 * the menu when somebody only passes it with the Tab key.
 */
export default function ExpandButton({
    toggleSidebar,
}: {
    readonly toggleSidebar: () => void;
}): ReactNode {
    return (
        <button
            type="button"
            className="sidebar-expand"
            title={NAME}
            aria-label={NAME}
            onClick={toggleSidebar}
        />
    );
}
