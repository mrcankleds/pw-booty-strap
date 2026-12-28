// Checks what an editor offers while a test is being written. Types that accept the right code can
// still complete nothing, so this asks TypeScript's language service, as an editor does.

import { expect, test } from 'bun:test';
import path from 'node:path';
import ts from 'typescript6';
import { TAGS } from './tags.ts';

const ROOT = path.resolve(import.meta.dir, '..');
// Forward slashes, as the compiler asks for files on every system.
const FILE = path.join(ROOT, 'tests', 'api', 'completions.virtual.ts').replaceAll('\\', '/');
const HEADER = `import type { TApiFixture } from 'pw-booty-strap/api';
import { Alert, button, definePage, textInput } from 'pw-booty-strap/pom';
import type { TPageData, test } from 'pw-booty-strap/pom';
import type { USERS_API } from './fixtures/users-wrapper.ts';
import { defineConfig, defineTags } from 'pw-booty-strap';
declare const APIS: TApiFixture<{ readonly users: typeof USERS_API }>;
`;
const PAGE =
    "path: '/', sections: { form: { save: (root) => root.getByText('Save') } }, api: 'users'";
const FORM = `const { form } = new (definePage({ path: '/', sections: { form: {
    email: textInput('Email'),
    error: (root) => new Alert(root.getByRole('alert'), { elements: { retry: button('Retry') } }),
} } }))(null!);
`;

const PAGE_DATA = `const pages = { ShopPage: class extends definePage({
    path: '/', api: 'users', endpoint: '/users',
    sections: { form: { email: textInput('Email') }, error: (root) => new Alert(root) },
}) {}, helper: 1 };
const data: TPageData<typeof pages, typeof test> = `;

/** A page that is written by hand, with the elements that the guide of Playwright would give it. */
const PLAIN_PAGE = `import type { Locator, Page } from '@playwright/test';
class PlainPage {
    public readonly heading: Locator;
    public readonly menu: { readonly home: Locator; readonly size: number };
    private readonly secret: Locator;
    public constructor(public readonly page: Page, name: string) {
        this.heading = page.getByText(name);
        this.menu = { home: this.heading, size: 1 };
        this.secret = this.heading;
    }
    public async goto(): Promise<void> {}
}
const plain: TPageData<{ PlainPage: typeof PlainPage }, typeof test> = `;

/** Values for the users API, in a project with two identities. */
const TEST_DATA = `import { createApiTest, type TApiTestData } from 'pw-booty-strap/api';
import { defineIdentities } from 'pw-booty-strap/auth';
import { USERS_API as USERS } from './fixtures/users-wrapper.ts';
const IDENTITIES = defineIdentities({ admin: {}, viewer: {} });
const made = createApiTest({ users: USERS }, { identities: IDENTITIES });
const values: TApiTestData<typeof USERS, typeof made.test> = `;

let source = '';
let version = 0;

const CONFIG = ts.getParsedCommandLineOfConfigFile(
    path.join(ROOT, 'tsconfig.json'),
    {},
    {
        ...ts.sys,
        onUnRecoverableConfigFileDiagnostic: ({ messageText }) => {
            throw new Error(ts.flattenDiagnosticMessageText(messageText, '\n'));
        },
    },
);
if (CONFIG === undefined) {
    throw new Error('tsconfig.json could not be read.');
}
const { options: OPTIONS } = CONFIG;
const SERVICE = ts.createLanguageService({
    getCompilationSettings: () => OPTIONS,
    getCurrentDirectory: () => ROOT,
    getDefaultLibFileName: (settings) => ts.getDefaultLibFilePath(settings),
    getScriptFileNames: () => [FILE],
    getScriptVersion: (file) => (file === FILE ? String(version) : '0'),
    getScriptSnapshot: (file) => {
        const text = file === FILE ? source : ts.sys.readFile(file);
        return text === undefined ? undefined : ts.ScriptSnapshot.fromString(text);
    },
    fileExists: (file) => file === FILE || ts.sys.fileExists(file),
    readFile: (file) => (file === FILE ? source : ts.sys.readFile(file)),
    // Follows the package manager's links. Without it, Playwright's own types are not found.
    realpath: (file) => ts.sys.realpath?.(file) ?? file,
    directoryExists: (folder) => ts.sys.directoryExists(folder),
    getDirectories: (folder) => ts.sys.getDirectories(folder),
});

/** Lists what the editor offers at the `|` in some code, in alphabetical order. */
function completionsAt(code: string): string[] {
    const position = HEADER.length + code.indexOf('|');
    source = HEADER + code.replace('|', '');
    version += 1;
    const found = SERVICE.getCompletionsAtPosition(FILE, position, {});
    return (found?.entries ?? []).map(({ name }) => name).sort();
}

test.each([
    ['the API of a page', "definePage({ path: '/', api: '|' });", ['users']],
    [
        'the endpoint of a page',
        `definePage({ ${PAGE}, endpoint: '|' });`,
        ['/users', '/users/{id}'],
    ],
    [
        'the filter mode of a page',
        `definePage({ ${PAGE}, endpoint: '/users', filter: '|' });`,
        ['auto', 'local', 'query'],
    ],
    [
        'the options of a page',
        "definePage({ path: '/', | });",
        ['api', 'endpoint', 'filter', 'sections'],
    ],
    ['the parts of a section', `${FORM}form.|`, ['email', 'error']],
    ['the elements of a component in a section', `${FORM}form.error.elements.|`, ['retry']],
    ['an endpoint of a client', "APIS.users.endpoint('|');", ['/users', '/users/{id}']],
    [
        'the methods of an endpoint',
        "APIS.users.endpoint('/users').|",
        ['filterBy', 'get', 'patch', 'post'],
    ],
    [
        'the fields to filter by',
        "APIS.users.endpoint('/users').filterBy({ | });",
        ['email', 'id', 'name'],
    ],
    [
        'the parameters to filter by',
        "APIS.users.endpoint('/users', { filter: 'query' }).filterBy({ | });",
        ['name', 'sort'],
    ],
    [
        'the groups of tags and your own',
        "defineTags({ checkout: '@checkout' }).c|",
        [...Object.keys(TAGS), 'checkout'].sort(),
    ],
    [
        'the tags below a tag',
        'defineTags({}).crud.|',
        ['any', 'create', 'delete', 'read', 'update'],
    ],
    [
        'the tags in a group of your own',
        "defineTags({ payment: { any: '@payment', card: '@payment/card' } }).payment.|",
        ['any', 'card'],
    ],
    ['the pages in page-data.ts', `${PAGE_DATA}{ | };`, ['ShopPage']],
    [
        'the settings of a page in page-data.ts',
        `${PAGE_DATA}{ ShopPage: { | } };`,
        [
            'accessibility',
            'dataFrom',
            'findRecord',
            'hiddenAtFirst',
            'lighthouse',
            'links',
            'needsSignIn',
            'open',
            'skip',
            'smallScreens',
            'tags',
            'whenApiFails',
            'whenEmpty',
        ],
    ],
    [
        'the tests to skip in page-data.ts',
        `${PAGE_DATA}{ ShopPage: { skip: { | } } };`,
        [
            'fits on a screen 320 pixels wide',
            'has no accessibility problems',
            'meets its minimum Lighthouse scores on desktop',
            'meets its minimum Lighthouse scores on mobile',
            'needs a sign-in',
            'opens',
            'opens and shows its parts',
            'shows a message when its API fails',
            'shows a message when its list is empty',
        ]
            .map((title) => (title.includes(' ') ? `"${title}"` : title))
            .sort(),
    ],
    [
        'the scores of one device in the config',
        'defineConfig({ use: { lighthouseOptions: { mobile: { | } } } });',
        ['accessibility', 'agenticBrowsing', 'bestPractices', 'performance', 'seo'],
    ],
    [
        'the parts of a page in page-data.ts',
        `${PAGE_DATA}{ ShopPage: { hiddenAtFirst: ['|'] } };`,
        ['error', 'form.email'],
    ],
    [
        'the parts of a page that is written by hand',
        `${PLAIN_PAGE}{ PlainPage: { hiddenAtFirst: ['|'] } };`,
        ['heading', 'menu.home'],
    ],
    [
        'the fields of the record that a page shows',
        `${PAGE_DATA}{ ShopPage: { findRecord: (page, { | }) => page.root } };`,
        ['email', 'id', 'name'],
    ],
    [
        'what people can do with an endpoint in test-data.ts',
        `${TEST_DATA}{ '/users': { permissions: { | } } };`,
        ['get', 'list', 'patch', 'post'],
    ],
    [
        'the people in test-data.ts',
        `${TEST_DATA}{ '/users': { permissions: { get: ['|'] } } };`,
        ['admin', 'admin:own', 'viewer', 'viewer:own'],
    ],
    [
        'the body after an identifier',
        "APIS.users.endpoint('/users').patch(1, { | });",
        ['email', 'name'],
    ],
])(
    'an editor completes %s',
    (_name, code, expected) => {
        expect(completionsAt(code)).toEqual(expected);
    },
    30_000,
);

test("an editor completes Playwright's settings and this package's in one config", () => {
    const settings = completionsAt('defineConfig({ | });');
    for (const name of ['testDir', 'projects', 'webServer', 'api', 'apiOptions']) {
        expect(settings).toContain(name);
    }
    expect(completionsAt('defineConfig({ use: { | } });')).toContain('baseURL');
    expect(completionsAt('defineConfig({ api: { shop: { | } } });')).toEqual([
        'allowPermanent',
        'baseUrl',
        'cleanUp',
        'filter',
        'generateTests',
        'includeErrorBody',
        'refusals',
        'requireBodies',
        'requireResponseFields',
        'resources',
        'schema',
    ]);
    expect(completionsAt("defineConfig({ apiOptions: { filter: '|' } });")).toEqual([
        'auto',
        'local',
        'query',
    ]);
}, 30_000);

test('an editor completes the locator methods inside a section', () => {
    const code = "definePage({ path: '/', sections: { form: { save: (root) => root.| } } });";
    expect(completionsAt(code)).toContain('getByRole');
}, 30_000);

test('an editor reports a misspelt endpoint where it is, with the ones that exist', () => {
    source = `${HEADER}definePage({ path: '/', api: 'users', endpoint: '/user' });`;
    version += 1;
    const problems = SERVICE.getSemanticDiagnostics(FILE).filter(
        // Unused imports: one of several, and all of a line.
        ({ code }) => code !== 6133 && code !== 6192,
    );
    expect(problems.map(({ messageText }) => messageText)).toEqual([
        `Type '"/user"' is not assignable to type '"/users" | "/users/{id}"'. Did you mean '"/users"'?`,
    ]);
}, 30_000);
