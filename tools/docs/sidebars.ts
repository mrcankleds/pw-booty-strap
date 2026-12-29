import type { SidebarsConfig } from '@docusaurus/plugin-content-docs';
import typedocSidebar from './docs/api/typedoc-sidebar.cjs';

/** Sidebar layout: generated API reference (the hand-written guides have their own sidebar). */
const SIDEBARS: SidebarsConfig = {
    docs: [
        {
            type: 'category',
            label: 'API Reference',
            collapsible: false, // it is the name of the menu
            link: { type: 'doc', id: 'api/index' },
            items: typedocSidebar,
        },
    ],
};

export default SIDEBARS;
