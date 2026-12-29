import type { Config } from '@docusaurus/types';
import type * as Preset from '@docusaurus/preset-classic';
import type { PluginOptions as SearchOptions } from '@easyops-cn/docusaurus-search-local';
import PACKAGE from '../../package.json';
import { RESTORE_SCRIPT } from './site/code-language.ts';
import { BASE_URL, LINKS } from './site/links.ts';
import { rehypeDropContents } from './markdown/rehype-drop-contents.mts';
import { rehypeStackedTables } from './markdown/rehype-stacked-tables.mts';
import { rehypeWholeFlags } from './markdown/rehype-whole-flags.mts';
import { remarkJavaScript } from './markdown/remark-javascript.mts';
import { RESTORE_SCROLL_SCRIPT } from './site/restore-scroll.ts';
import { searchMetadataOf } from './site/search-metadata.mts';
import { thirdPartyNoticesPlugin } from './site/third-party-notices-plugin.ts';

/** The picture of a shared link in words, for people who cannot see it. */
const SOCIAL_CARD_TEXT =
    'pw-booty-strap: kick-start your Playwright tests. A smiling theatre mask tips a red cowboy boot like a hat.';

// The cache on disk grows to hundreds of megabytes, saves a few seconds, and hides the warnings of files
// that did not change.
process.env['DOCUSAURUS_NO_PERSISTENT_CACHE'] = 'true';

/**
 * Docusaurus configuration: the classic preset with the colours of the logo (see
 * `src/css/tokens.css`).
 */
const CONFIG: Config = {
    title: PACKAGE.name,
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
            const metadata = searchMetadataOf(params.filePath, params.fileContent);
            return { ...result, frontMatter: { ...result.frontMatter, ...metadata } };
        },
    },
    // The version that the site describes, for the footer.
    customFields: { version: PACKAGE.version },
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
                    rehypePlugins: [rehypeStackedTables, rehypeWholeFlags],
                },
                blog: false,
                // The search page tells search engines to leave it out, so it is not offered to them.
                sitemap: { ignorePatterns: [`${BASE_URL}search/`] },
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
                hashed: 'filename', // so that a browser never keeps an old index
                explicitSearchResultPath: true,
                // The label of the top bar would open the path of every result, and the JavaScript samples
                // would be found twice.
                ignoreCssSelectors: ['.navbar', '[class*="sample_"] > :last-child'],
            } satisfies SearchOptions,
        ],
    ],
    themeConfig: {
        image: 'img/social-card.png', // also the social preview on GitHub, uploaded there by hand
        // What a shared link shows beside the title, the description and the picture of its page.
        metadata: [
            { property: 'og:site_name', content: PACKAGE.name },
            { property: 'og:type', content: 'website' },
            { property: 'og:image:alt', content: SOCIAL_CARD_TEXT },
            { name: 'twitter:image:alt', content: SOCIAL_CARD_TEXT },
        ],
        // Docusaurus is light, with a switch, unless it is told otherwise.
        colorMode: { defaultMode: 'dark', disableSwitch: true },
        docs: { sidebar: { hideable: true } },
        navbar: {
            items: [
                { to: '/docs/', label: 'Guides', position: 'left', activeBasePath: 'docs' },
                { to: '/api', label: 'API Reference', position: 'left' },
                // Without this line the search comes last, after the links.
                { type: 'search', position: 'right' },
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
                'Released under the MIT licence. Independent project; not affiliated with Microsoft or the Playwright team.',
        },
        // `src/css/custom.css` has the colours. A theme here would repeat them on every word of every page.
        prism: { theme: { plain: {}, styles: [] }, additionalLanguages: ['bash', 'json'] },
    } satisfies Preset.ThemeConfig,
};

export default CONFIG;
