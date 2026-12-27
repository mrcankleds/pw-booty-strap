/**
 * The search description of each guide, by file name in `docs/`. They are set here because front
 * matter in a guide would show as a table on GitHub.
 */
export const GUIDE_DESCRIPTIONS: Readonly<Record<string, string>> = {
    'README.md':
        'Every pw-booty-strap guide: getting started, page objects, API testing, sign-in and running tests.',
    'accessibility.md':
        'Check pages for accessibility problems with axe inside your Playwright tests, and see what a check cannot find.',
    'api-testing.md':
        'Generate a typed client from an OpenAPI document and write Playwright API tests that validate every response.',
    'authentication.md':
        'Fetch, cache, refresh and share tokens between Playwright workers, and choose which identity each test runs as.',
    'backends.md':
        'Find the OpenAPI address of Spring Boot, ASP.NET Core, FastAPI, Django, Laravel, Rails, NestJS and more for API tests.',
    'ci-and-debugging.md':
        'Run your Playwright tests on a build server, keep traces and reports, and find out why a test failed.',
    'cleaning-up.md':
        'Delete the records your Playwright tests create through your API, even when a test fails or a run stops.',
    'components.md':
        'Typed page-object components for Playwright: dialogs, tables, menus, date pickers, form fields and more.',
    'examples-api.md':
        'Example identities, test data and API tests for two APIs, shown as whole files from a working project.',
    'examples.md':
        'An example Playwright project with two sites: its config, page objects and journeys, shown as whole files.',
    'existing-projects.md':
        'Add page objects, typed API calls or sign-in to a Playwright Test project you already have.',
    'generated-tests.md':
        'Generate Playwright tests for every endpoint in your OpenAPI schema: what it does, refuses and allows.',
    'generated-ui-tests.md':
        'Generate first UI tests from your Playwright page objects, including accessibility, Lighthouse and empty-data checks.',
    'getting-started.md':
        'Create a Playwright Test project with one command, then write a test of your own site.',
    'lighthouse.md':
        'Check speed, good practice, SEO and AI agents with Lighthouse inside your Playwright tests, each with a switch.',
    'page-objects.md':
        'Organise Playwright UI tests with one typed class per page and reusable components inside it.',
    'stability.md':
        'Supported Node.js, TypeScript and Playwright versions, the public API and what can change before 1.0.',
    'tags.md': 'Group Playwright tests with tags such as @smoke, and choose which group to run.',
    'troubleshooting.md':
        'Fix common pw-booty-strap errors and turn on debug logging to see what the package is doing.',
};
