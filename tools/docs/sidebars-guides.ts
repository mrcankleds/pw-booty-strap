import type { SidebarsConfig } from '@docusaurus/plugin-content-docs';

/**
 * Guides sidebar, grouped as in `docs/README.md`, in reading order. Ids are file names in the
 * repository's `docs/` folder.
 */
const SIDEBARS: SidebarsConfig = {
    guides: [
        'README',
        {
            type: 'category',
            label: 'Start',
            collapsed: false,
            items: ['getting-started', 'existing-projects', 'python', 'examples', 'examples-api'],
        },
        {
            type: 'category',
            label: 'Page Objects',
            collapsed: false,
            items: [
                'page-objects',
                'components',
                'accessibility',
                'lighthouse',
                'generated-ui-tests',
            ],
        },
        {
            type: 'category',
            label: 'API',
            collapsed: false,
            items: ['api-testing', 'graphql', 'backends', 'generated-tests', 'cleaning-up'],
        },
        {
            type: 'category',
            label: 'Sign-In',
            collapsed: false,
            items: ['authentication'],
        },
        {
            type: 'category',
            label: 'Running',
            collapsed: false,
            items: ['tags', 'linting', 'ai-assistants', 'ci-and-debugging', 'troubleshooting'],
        },
        {
            type: 'category',
            label: 'Reference',
            collapsed: false,
            items: ['stability', 'upgrading-from-0.5'],
        },
    ],
};

export default SIDEBARS;
