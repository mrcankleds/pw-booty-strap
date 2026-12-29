const REPOSITORY = 'https://github.com/mrcankleds/pw-booty-strap';

/** Where the site starts: GitHub Pages serves a project at https://<owner>.github.io/<repository>/. */
export const BASE_URL = '/pw-booty-strap/';

/** The addresses outside the site, for the top bar, the footer and the front page. */
export const LINKS = {
    repository: REPOSITORY,
    npm: 'https://www.npmjs.com/package/pw-booty-strap',
    changelog: `${REPOSITORY}/blob/main/CHANGELOG.md`,
    contributing: `${REPOSITORY}/blob/main/CONTRIBUTING.md`,
    translating: `${REPOSITORY}/blob/main/tools/docs/README.md#languages`,
    security: `${REPOSITORY}/blob/main/SECURITY.md`,
    discussions: `${REPOSITORY}/discussions`,
    bug: `${REPOSITORY}/issues/new?template=bug-report.yml`,
    feature: `${REPOSITORY}/issues/new?template=feature-request.yml`,
} as const;
