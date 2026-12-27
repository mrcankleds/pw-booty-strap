import type { Config } from '@docusaurus/types';
import type * as Preset from '@docusaurus/preset-classic';
import PACKAGE from '../../package.json';
import { GUIDE_DESCRIPTIONS } from './guide-descriptions.ts';
import { rehypeAnchorTargets } from './rehype-anchor-targets.ts';
import { rehypeStackedTables } from './rehype-stacked-tables.ts';
import { thirdPartyNoticesPlugin } from './third-party-notices-plugin.ts';

/**
 * Docusaurus configuration. Playwright's own documentation is built with Docusaurus, so the
 * look and feel matches by using the classic preset with a Playwright-green palette
 * (see `src/css/custom.css`).
 */
const CONFIG: Config = {
    title: 'pw-booty-strap',
    tagline: 'A starter and toolkit for Playwright Test.',
    favicon: 'img/favicon.svg',
    // GitHub Pages serves a project site at https://<owner>.github.io/<repo>/.
    url: 'https://mrcankleds.github.io',
    baseUrl: '/pw-booty-strap/',
    organizationName: 'mrcankleds',
    projectName: 'pw-booty-strap',
    // Every page is a folder with an index.html, which GitHub Pages serves with or without the slash.
    trailingSlash: true,
    onBrokenLinks: 'throw',
    onBrokenAnchors: 'throw',
    markdown: {
        hooks: { onBrokenMarkdownLinks: 'throw' },
        parseFrontMatter: async (params) => {
            const result = await params.defaultParseFrontMatter(params);
            const guide = /[\\/]docs[\\/]([^\\/]+\.md)$/.exec(params.filePath)?.[1] ?? '';
            const description = GUIDE_DESCRIPTIONS[guide];
            if (description !== undefined) {
                result.frontMatter['description'] = description;
            }
            return result;
        },
    },
    i18n: { defaultLocale: 'en', locales: ['en'] },
    plugins: [
        thirdPartyNoticesPlugin,
        [
            // The hand-written guides live in the repository's top-level `docs/` folder, so they
            // read well on GitHub and npm as well as here. The generated API reference stays in
            // this workspace's `docs/api` (see config/typedoc.json).
            '@docusaurus/plugin-content-docs',
            {
                id: 'guides',
                path: '../../docs',
                routeBasePath: 'docs',
                sidebarPath: './sidebars-guides.ts',
                rehypePlugins: [rehypeStackedTables],
            },
        ],
    ],
    presets: [
        [
            'classic',
            {
                docs: {
                    routeBasePath: '/',
                    sidebarPath: './sidebars.ts',
                    rehypePlugins: [rehypeAnchorTargets, rehypeStackedTables],
                },
                blog: false,
                theme: { customCss: './src/css/custom.css' },
            } satisfies Preset.Options,
        ],
    ],
    themeConfig: {
        image: 'img/social-card.png',
        colorMode: { respectPrefersColorScheme: true },
        docs: { sidebar: { hideable: true } },
        navbar: {
            title: 'pw-booty-strap',
            logo: { alt: 'pw-booty-strap logo', src: 'img/logo.svg' },
            items: [
                { to: '/docs/', label: 'Guides', position: 'left', activeBaseRegex: '^/docs' },
                { to: '/api', label: 'API Reference', position: 'left' },
                // The version that the site describes, linked to what changed in it.
                {
                    href: 'https://github.com/mrcankleds/pw-booty-strap/blob/main/CHANGELOG.md',
                    label: `v${PACKAGE.version}`,
                    position: 'right',
                },
                {
                    href: 'https://github.com/mrcankleds/pw-booty-strap',
                    label: 'GitHub',
                    position: 'right',
                },
                {
                    href: 'https://www.npmjs.com/package/pw-booty-strap',
                    label: 'npm',
                    position: 'right',
                },
            ],
        },
        footer: {
            style: 'light',
            // A plain file, not a page: `pathname://` adds the base URL and skips the link check.
            links: [{ label: 'Third-Party Notices', to: 'pathname:///third-party-notices.txt' }],
            copyright:
                'Released under the MIT licence.<br />Independent project, not affiliated with Microsoft or the Playwright team.',
        },
        prism: { additionalLanguages: ['bash', 'json'] },
    } satisfies Preset.ThemeConfig,
};

export default CONFIG;
