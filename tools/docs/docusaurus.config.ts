import type { Config } from '@docusaurus/types';
import type * as Preset from '@docusaurus/preset-classic';
import type { PluginOptions as SearchOptions } from '@easyops-cn/docusaurus-search-local';
import PACKAGE from '../../package.json';
import { RESTORE_SCRIPT } from './code-language.ts';
import { CODE_THEME } from './code-theme.ts';
import { devLanguagesPlugin } from './dev-languages-plugin.ts';
import { GUIDE_DESCRIPTIONS } from './guide-descriptions.ts';
import { BASE_URL, LINKS } from './links.ts';
import { LANGUAGES } from './languages.ts';
import { rehypeAnchorTargets } from './rehype-anchor-targets.ts';
import { rehypeDropContents } from './rehype-drop-contents.ts';
import { rehypeStackedTables } from './rehype-stacked-tables.ts';
import { rehypeWholeFlags } from './rehype-whole-flags.ts';
import { remarkJavaScript } from './remark-javascript.ts';
import { RESTORE_SCROLL_SCRIPT } from './restore-scroll.ts';
import { thirdPartyNoticesPlugin } from './third-party-notices-plugin.ts';

/**
 * Docusaurus configuration: the classic preset with the colours of the logo (see
 * `src/css/tokens.css`).
 */
const CONFIG: Config = {
    title: 'pw-booty-strap',
    tagline: 'Kick-start your Playwright tests',
    favicon: 'img/logo.svg',
    headTags: [
        // The icon on the home screen of a phone, which cannot be an SVG.
        {
            tagName: 'link',
            attributes: { rel: 'apple-touch-icon', href: `${BASE_URL}img/icon.png` },
        },
        { tagName: 'script', attributes: {}, innerHTML: RESTORE_SCRIPT },
        { tagName: 'script', attributes: {}, innerHTML: RESTORE_SCROLL_SCRIPT },
    ],
    url: 'https://mrcankleds.github.io',
    baseUrl: BASE_URL,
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
    // Every language but English has a folder in `i18n/`. What is not translated shows in English.
    i18n: {
        defaultLocale: 'en',
        locales: Object.keys(LANGUAGES),
        localeConfigs: Object.fromEntries(
            Object.entries(LANGUAGES).map(([locale, label]) => [locale, { label }]),
        ),
    },
    // The version that the site describes, for the footer.
    customFields: { version: PACKAGE.version },
    plugins: [
        thirdPartyNoticesPlugin,
        devLanguagesPlugin,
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
                remarkPlugins: [remarkJavaScript],
                rehypePlugins: [rehypeDropContents, rehypeStackedTables, rehypeWholeFlags],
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
                    remarkPlugins: [[remarkJavaScript, { examplesOnly: true }]],
                    rehypePlugins: [rehypeAnchorTargets, rehypeStackedTables, rehypeWholeFlags],
                },
                blog: false,
                // The drawing keeps its hidden eye and the names of its parts (see Maskman.tsx).
                svgr: { svgrConfig: { svgo: false } },
                theme: {
                    customCss: [
                        './src/css/tokens.css',
                        './src/css/layout.css',
                        './src/css/custom.css',
                    ],
                },
            } satisfies Preset.Options,
        ],
    ],
    themes: [
        [
            // Search without an account or a request to another site: the build writes the index, and
            // the browser downloads it when somebody opens the search.
            '@easyops-cn/docusaurus-search-local',
            {
                docsRouteBasePath: ['docs', '/'],
                docsDir: ['../../docs', 'docs'],
                indexBlog: false,
                language: Object.keys(LANGUAGES), // how each language shortens its words
                hashed: 'filename', // so that a browser never keeps an old index
                explicitSearchResultPath: true,
                // The label of the top bar would open the path of every result, and the JavaScript samples
                // would be found twice.
                ignoreCssSelectors: ['.navbar', '.language-ts + .language-js'],
            } satisfies SearchOptions,
        ],
    ],
    themeConfig: {
        image: 'img/social-card.png', // also the social preview on GitHub, uploaded there by hand
        colorMode: { defaultMode: 'dark', disableSwitch: true },
        docs: { sidebar: { hideable: true } },
        navbar: {
            title: 'pw-booty-strap',
            items: [
                { to: '/docs/', label: 'Guides', position: 'left', activeBasePath: 'docs' },
                { to: '/api', label: 'API Reference', position: 'left' },
                // Without this line the search comes last, after the links.
                { type: 'search', position: 'right' },
                { type: 'localeDropdown', position: 'right' },
                {
                    href: LINKS.repository,
                    label: 'GitHub',
                    position: 'right',
                    className: 'icon-link icon-link--github',
                },
                {
                    href: LINKS.npm,
                    label: 'npm',
                    position: 'right',
                    className: 'icon-link icon-link--npm',
                },
            ],
        },
        footer: {
            logo: { alt: '', src: 'img/logo.svg', width: 56, height: 56 },
            links: [
                {
                    title: 'Learn',
                    items: [
                        { label: 'Get Started', to: '/docs/getting-started' },
                        { label: 'Guides', to: '/docs/' },
                        { label: 'API Reference', to: '/api' },
                        { label: 'Search', to: '/search' }, // the results box cannot be reached with Tab
                    ],
                },
                {
                    title: 'Get Help',
                    items: [
                        { label: 'Troubleshooting', to: '/docs/troubleshooting' },
                        { label: 'Ask a Question', href: LINKS.discussions },
                        { label: 'Report a Bug', href: LINKS.bug },
                    ],
                },
                {
                    title: 'Project',
                    items: [
                        { label: 'Contribute', href: LINKS.contributing },
                        { label: 'Security', href: LINKS.security },
                        // A plain file, not a page: `pathname://` adds the base URL and skips the link check.
                        { label: 'Third-Party Notices', to: 'pathname:///third-party-notices.txt' },
                    ],
                },
            ],
            // `src/theme/Footer/Copyright.tsx` puts the name and the version above it.
            copyright:
                'Released under the MIT licence. Independent project; not affiliated with Microsoft or Playwright team.',
        },
        prism: { theme: CODE_THEME, additionalLanguages: ['bash', 'json'] },
    } satisfies Preset.ThemeConfig,
};

export default CONFIG;
