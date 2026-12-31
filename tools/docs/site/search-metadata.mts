/** What a search engine shows for a page: the title of its result and the text below it. */
interface ISearchMetadata {
    readonly title: string;
    readonly description: string;
}

/**
 * The search result of each guide, by file name in `docs/`. The heading of a guide is short, because
 * its reader knows what the site is about. In a list of results nobody does, so the title says more.
 * They are set here because front matter in a guide would show as a table on GitHub.
 */
export const GUIDES: Readonly<Record<string, ISearchMetadata>> = {
    'README.md': {
        title: 'Playwright Testing Guides',
        description:
            'Every pw-booty-strap guide: getting started, page objects, API testing, sign-in and running tests.',
    },
    'accessibility.md': {
        title: 'Accessibility Testing with Playwright and axe',
        description:
            'Check pages for accessibility problems with axe inside your Playwright tests, and see what a check cannot find.',
    },
    'api-testing.md': {
        title: 'Playwright API Testing from OpenAPI',
        description:
            'Generate a typed client from an OpenAPI document and write Playwright API tests that validate every response.',
    },
    'authentication.md': {
        title: 'Authentication in Playwright Tests',
        description:
            'Fetch, cache, refresh and share tokens between Playwright workers, and choose which identity each test runs as.',
    },
    'backends.md': {
        title: 'Find the OpenAPI Address of Your Backend',
        description:
            'Find the OpenAPI address of Spring Boot, ASP.NET Core, FastAPI, Django, Laravel, Rails, NestJS and more for API tests.',
    },
    'graphql.md': {
        title: 'Test a GraphQL API with Playwright',
        description:
            'Call a GraphQL API with typed queries in Playwright tests, and have tests written from its schema, with unions, pages and errors.',
    },
    'linting.md': {
        title: 'Lint Playwright Tests with ESLint',
        description:
            'Find mistakes in Playwright tests before you run them, such as a missing await or a forgotten test.only, with ESLint beside TypeScript 7.',
    },
    'ai-assistants.md': {
        title: 'Use AI Assistants to Write Playwright Tests',
        description:
            'Give Claude Code, Codex, GitHub Copilot, Cursor or Antigravity a skill, so that they write Playwright tests with ready-made page objects.',
    },
    'ci-and-debugging.md': {
        title: 'Run Playwright Tests in CI and Debug Them',
        description:
            'Run your Playwright tests on a build server, keep traces and reports, and find out why a test failed.',
    },
    'cleaning-up.md': {
        title: 'Clean Up Test Data in Playwright',
        description:
            'Delete the records your Playwright tests create through your API, even when a test fails or a run stops.',
    },
    'components.md': {
        title: 'Playwright Component Library for Page Objects',
        description:
            'Typed page-object components for Playwright: dialogs, tables, menus, date pickers, form fields and more.',
    },
    'examples-api.md': {
        title: 'Playwright API Test Examples',
        description:
            'Example identities, test data and API tests for three APIs, shown as whole files from a working project.',
    },
    'examples.md': {
        title: 'Example Playwright Project in TypeScript',
        description:
            'An example Playwright project with two sites: its config, page objects and journeys, shown as whole files.',
    },
    'existing-projects.md': {
        title: 'Add to an Existing Playwright Project',
        description:
            'Add page objects, typed API calls or sign-in to a Playwright Test project you already have.',
    },
    'python.md': {
        title: 'Write Playwright Tests in Python',
        description:
            'Get page objects and first pytest tests in Python from the pages of your site, also behind a sign-in.',
    },
    'generated-tests.md': {
        title: 'Generate Playwright API Tests from OpenAPI',
        description:
            'Generate Playwright tests for every endpoint in your OpenAPI schema: what it does, refuses and allows.',
    },
    'generated-ui-tests.md': {
        title: 'Generate Playwright UI Tests from Page Objects',
        description:
            'Generate first UI tests from your Playwright page objects, including accessibility, Lighthouse and empty-data checks.',
    },
    'getting-started.md': {
        title: 'Start a Playwright Test Project',
        description:
            'Create a Playwright Test project with one command, then write a test of your own site.',
    },
    'lighthouse.md': {
        title: 'Lighthouse Checks in Playwright Tests',
        description:
            'Check speed, good practice, SEO and AI agents with Lighthouse inside your Playwright tests, each with a switch.',
    },
    'page-objects.md': {
        title: 'Playwright Page Object Model in TypeScript',
        description:
            'Organise Playwright UI tests with one typed class per page and reusable components inside it.',
    },
    'upgrading-from-0.5.md': {
        title: 'Upgrading from 0.5',
        description:
            'Update Lighthouse and accessibility settings, regenerate UI tests and choose browsers from your environment.',
    },
    'stability.md': {
        title: 'Supported Versions and Stability',
        description:
            'Supported Node.js, TypeScript and Playwright versions, the public API and what can change before 1.0.',
    },
    'tags.md': {
        title: 'Group Playwright Tests with Tags',
        description:
            'Group Playwright tests with tags such as @smoke, and choose which group to run.',
    },
    'troubleshooting.md': {
        title: 'Troubleshooting',
        description:
            'Fix common pw-booty-strap errors and turn on debug logging to see what the package is doing.',
    },
};

/** The parts of the API reference, by folder in `docs/api/`. */
const API_PARTS: Readonly<Record<string, string>> = {
    api: 'API Testing',
    auth: 'Authentication',
    config: 'Configuration',
    pom: 'Page Objects',
};

/** Search engines cut a longer description off. */
const LONGEST_DESCRIPTION = 160;

const headingOf = (markdown: string): string => /^# (.+)$/mu.exec(markdown)?.[1] ?? '';

/** As many whole sentences as fit, or the start of the first one. */
function shorten(text: string): string {
    if (text.length <= LONGEST_DESCRIPTION) {
        return text;
    }
    const start = text.slice(0, LONGEST_DESCRIPTION);
    const sentences = /^.*[.!?](?= )/u.exec(start)?.[0];
    return sentences ?? `${start.slice(0, start.lastIndexOf(' '))}…`;
}

/**
 * The first paragraph that says what the page is about, as plain text. Without it, Docusaurus takes the
 * first line, which is often only "Extends Element" or half a sentence.
 */
function firstParagraphOf(markdown: string): string {
    const [, body = ''] = markdown.replace(/^```[\s\S]*?^```$/gmu, '').split(/^# .+$/mu);
    const paragraph = body
        .split(/\n\s*\n/u)
        .map((block) => block.trim())
        .find((block) => block !== '' && !/^(?:Extends \[|#|\*\*|[-|>] ?)/u.test(block));
    return (paragraph ?? '')
        .replace(/\[([^\]]+)\]\([^)]*\)/gu, '$1')
        .replace(/[`\\]/gu, '')
        .replace(/\s+/gu, ' ');
}

/** The front matter that gives a page its search result, from its address on disk and its text. */
export function searchMetadataOf(filePath: string, markdown: string): Record<string, string> {
    const file = filePath.replaceAll('\\', '/');
    const heading = headingOf(markdown);
    const [, page] = /\/docs\/api\/(.+)\.md$/u.exec(file) ?? [];
    if (page === undefined) {
        const guide = GUIDES[file.slice(file.lastIndexOf('/') + 1)];
        // The menu and the links to the next page keep the short heading.
        return guide === undefined ? {} : { ...guide, sidebar_label: heading };
    }
    if (page === 'index') {
        return {
            description:
                'Every class, function and type of pw-booty-strap: configuration, page objects, API testing and authentication for Playwright.',
        };
    }
    const [folder = '', ...rest] = page.split('/');
    const isPart = rest.join('/') === 'index';
    const part = isPart ? 'API Reference' : (API_PARTS[folder] ?? '');
    const description = shorten(firstParagraphOf(markdown));
    return {
        title: `${heading} - ${part}`,
        ...(description !== '' && { description }),
        // The other pages have a label in the menu, which the links to the next page use.
        ...(isPart && { pagination_label: heading }),
    };
}
