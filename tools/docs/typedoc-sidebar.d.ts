declare module '*/typedoc-sidebar.cjs' {
    import type { SidebarsConfig } from '@docusaurus/plugin-content-docs';

    const sidebar: Extract<SidebarsConfig[string], readonly unknown[]>;
    export default sidebar;
}
