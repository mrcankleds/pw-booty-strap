import type { SidebarsConfig } from '@docusaurus/plugin-content-docs';
import typedocSidebar from './docs/api/typedoc-sidebar.cjs';

/** Items without a translation, which must differ in more than their labels. */
type TItems = Extract<SidebarsConfig[string], readonly unknown[]>;

/** Names each item by its place, because a label such as "Tags" appears more than once. */
const withKeys = (items: TItems, place = 'api'): TItems =>
    items.map((item) => {
        if (typeof item === 'string' || !('label' in item)) {
            return item;
        }
        const key = `${place}/${String(item.label)}`;
        return item.type === 'category' && Array.isArray(item.items)
            ? { ...item, key, items: withKeys(item.items, key) }
            : { ...item, key };
    }) as TItems;

/** Sidebar layout: generated API reference (the hand-written guides have their own sidebar). */
const SIDEBARS: SidebarsConfig = {
    docs: [
        {
            type: 'category',
            label: 'API Reference',
            collapsible: false, // it is the name of the menu
            link: { type: 'doc', id: 'api/index' },
            items: withKeys(typedocSidebar),
        },
    ],
};

export default SIDEBARS;
