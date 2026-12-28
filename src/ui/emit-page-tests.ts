// Renders the generated tests of one page object.

import { GENERATED_MARKER, importPath, keyOf, literal, quote } from '../generate/index.ts';
import type { IPageApi, IPageVisit, ISignedOutVisit } from '../lib/ui-files.ts';
import type { TLighthouseDevice } from '../pom/lighthouse/index.ts';
import type { TTagPath } from '../tags.ts';
import { PACKAGE_FIXTURES, shownPath, type IUiProject } from './project-files.ts';

/** What the tests of a page object are rendered from. */
export interface IPageTestInput {
    /** The name that it is exported with. */
    readonly name: string;
    /** The names of its parts. */
    readonly parts: readonly string[];
    /** The endpoint that it uses. */
    readonly api: IPageApi | undefined;
    /** The address that it gets its data from, when `page-data.ts` says so. */
    readonly dataFrom?: string | undefined;
    /** Whether the answer from that address was seen not to hold one list. */
    readonly hadNoList?: boolean | undefined;
    /** Whether it keeps something from visitors without a sign-in. */
    readonly needsSignIn?: boolean | undefined;
    /** The file with the generated values of that API, when there is one. */
    readonly apiValues: string | undefined;
}

/**
 * Renders one test.
 *
 * @param title - Its title.
 * @param tags - Where its own tags are in `TAGS`.
 * @param fixtures - The names of its fixtures.
 * @param steps - Its lines.
 * @returns The lines.
 */
function testLines(
    title: string,
    tags: readonly TTagPath[],
    fixtures: readonly string[],
    steps: readonly string[],
): readonly string[] {
    const own = tags.map((tag) => `TAGS.${tag}`).join(', ');
    return [
        '',
        `test(${quote(title)}, { tag: PAGE.tags(${own}) }, async ({ ${fixtures.join(', ')} }) => {`,
        ...steps.map((line) => (line === '' ? '' : `    ${line}`)),
        '});',
    ];
}

/**
 * Renders the test that creates a record and looks for it on the page.
 *
 * @param input - The page object.
 * @returns The lines, or none when its API cannot create one.
 */
function recordTest(input: IPageTestInput): readonly string[] {
    const { name, api, apiValues } = input;
    if (api === undefined || apiValues === undefined || !canCreate(api)) {
        return [];
    }
    const endpoint = quote(api.endpoint);
    return testLines(
        `${name} shows a new record of ${api.endpoint}`,
        [],
        ['web', 'api'],
        [
            `const record = await DATA.createItem(${endpoint}, { api });`,
            '',
            `const page = await PAGE.open({ web, api });`,
            '',
            'await PAGE.expectRecord(page, record);',
        ],
    );
}

/**
 * Whether a page's API can create a record for its list.
 *
 * @param api - The endpoint that the page uses.
 * @returns `true` when it can both add and list, and the path needs no identifier.
 */
function canCreate(api: IPageApi): boolean {
    const { endpoint, methods } = api;
    return !endpoint.includes('{') && methods.includes('post') && methods.includes('get');
}

/**
 * Renders the names of the parts that more than one test looks for.
 *
 * @param parts - The names.
 * @returns The lines.
 */
function partLines(parts: readonly string[]): readonly string[] {
    return parts.length === 0
        ? ['const PARTS = [] as const;']
        : ['const PARTS = [', ...parts.map((part) => `    ${quote(part)},`), '] as const;'];
}

/**
 * Renders the test that opens the page and looks for its parts.
 *
 * @param input - The page object.
 * @param names - The names of the fixtures.
 * @returns The lines.
 */
function openingTest(input: IPageTestInput, names: readonly string[]): readonly string[] {
    const { name, parts } = input;
    return testLines(
        parts.length > 0 ? `${name} opens and shows its parts` : `${name} opens`,
        ['run.smoke', 'run.noChanges'],
        names,
        [
            `const page = await PAGE.open({ ${names.join(', ')} });`,
            '',
            'await PAGE.expectShown(page, PARTS);',
        ],
    );
}

/**
 * Renders the test that checks the page for accessibility problems. It looks for the parts first,
 * because a page that is still loading, or that shows nothing, has few problems to find.
 *
 * @param name - The name of the page object.
 * @param names - The names of the fixtures.
 * @returns The lines.
 */
function accessibilityTest(name: string, names: readonly string[]): readonly string[] {
    return testLines(
        `${name} is accessible`,
        ['check.accessibility', 'run.noChanges'],
        [...names, 'accessibility'],
        [
            'const options = PAGE.accessibilityOptions();',
            `const page = await PAGE.open({ ${names.join(', ')} });`,
            'await PAGE.expectShown(page, PARTS);',
            '',
            'await accessibility.check(undefined, options);',
        ],
    );
}

/**
 * Renders the test that the page does not scroll sideways on a small screen. It has the tag of the
 * accessibility tests, because it is one of their rules and needs only one browser as well.
 *
 * @param name - The name of the page object.
 * @param names - The names of the fixtures.
 * @returns The lines.
 */
function smallScreenTest(name: string, names: readonly string[]): readonly string[] {
    return testLines(
        `${name} fits on a small screen`,
        ['check.accessibility', 'run.noChanges'],
        names,
        [
            'PAGE.skipWithoutSmallScreens();',
            `const page = await PAGE.open({ ${names.join(', ')} });`,
            'await PAGE.expectShown(page, PARTS);',
            '',
            'await PAGE.expectFitsSmallScreen(page);',
        ],
    );
}

/**
 * Renders the test that somebody without a sign-in does not see the page, or some of its parts. One
 * title covers both, because `page-data.ts` says which, and may change.
 *
 * @param name - The name of the page object.
 * @param names - The names of the fixtures.
 * @returns The lines.
 */
function signInTest(name: string, names: readonly string[]): readonly string[] {
    return testLines(`${name} needs a sign-in`, ['check.negative', 'run.noChanges'], names, [
        `await PAGE.expectNeedsSignIn({ ${names.join(', ')} });`,
    ]);
}

/** The devices that a page is checked on, with a test for each. */
const LIGHTHOUSE_DEVICES: readonly TLighthouseDevice[] = ['desktop', 'mobile'];

/**
 * Renders the test that checks the page with Lighthouse on a device. It opens the page first, because
 * Lighthouse needs its address, and would score an error page as well.
 *
 * @param name - The name of the page object.
 * @param names - The names of the fixtures.
 * @param device - The device.
 * @returns The lines.
 */
function lighthouseTest(
    name: string,
    names: readonly string[],
    device: TLighthouseDevice,
): readonly string[] {
    return testLines(
        `${name} has good Lighthouse scores on ${device}`,
        ['check.performance', 'run.noChanges'],
        [...names, 'lighthouse'],
        [
            'const options = PAGE.lighthouseOptions();',
            `const page = await PAGE.open({ ${names.join(', ')} });`,
            'await PAGE.expectShown(page, PARTS);',
            '',
            `await lighthouse.check(options, ${quote(device)});`,
        ],
    );
}

/**
 * Renders the tests of the page itself that the settings can turn off.
 *
 * @param project - The project's files.
 * @param input - The page object.
 * @param names - The names of the fixtures.
 * @returns The lines.
 */
function checkTests(
    project: IUiProject,
    input: IPageTestInput,
    names: readonly string[],
): readonly string[] {
    const { name, needsSignIn } = input;
    return [
        ...(project.accessibility ? accessibilityTest(name, names) : []),
        ...(project.smallScreens ? smallScreenTest(name, names) : []),
        ...(project.signIn && needsSignIn === true ? signInTest(name, names) : []),
        ...(project.lighthouse
            ? LIGHTHOUSE_DEVICES.flatMap((device) => lighthouseTest(name, names, device))
            : []),
    ];
}

/**
 * Renders the test that opens the page while its list is empty.
 *
 * @param input - The page object.
 * @param names - The names of the fixtures.
 * @returns The lines, or none when there is no list to empty.
 */
function emptyApiTest(input: IPageTestInput, names: readonly string[]): readonly string[] {
    const { name, api, dataFrom, hadNoList } = input;
    const hasList =
        dataFrom === undefined
            ? // Only the client of a list has it.
              api?.methods.includes('filterBy') === true
            : hadNoList !== true;
    return hasList
        ? testLines(`${name} says when there is nothing to show`, ['run.noChanges'], names, [
              `const page = await PAGE.openWithEmptyApi({ ${names.join(', ')} });`,
              '',
              'await PAGE.expectEmptyShown(page);',
          ])
        : [];
}

/**
 * Renders the test that opens the page while its API fails.
 *
 * @param input - The page object.
 * @param names - The names of the fixtures.
 * @returns The lines, or none when it is not known to read anything.
 */
function failingApiTest(input: IPageTestInput, names: readonly string[]): readonly string[] {
    const { name, api, dataFrom } = input;
    return dataFrom !== undefined || api?.methods.includes('get') === true
        ? testLines(`${name} says when its API fails`, ['check.negative', 'run.noChanges'], names, [
              `const page = await PAGE.openWithFailingApi({ ${names.join(', ')} });`,
              '',
              'await PAGE.expectFailureShown(page);',
          ])
        : [];
}

/**
 * Renders the generated tests of a page object.
 *
 * @param project - The project's files.
 * @param input - The page object.
 * @returns The file content.
 *
 * @internal
 */
export function renderPageTests(project: IUiProject, input: IPageTestInput): string {
    const { name, apiValues } = input;
    const { cwd, output, pages, pageData, fixtures } = project;
    const names = project.hasApi ? ['web', 'api'] : ['web'];
    const record = project.apiData ? recordTest(input) : [];

    return [
        GENERATED_MARKER,
        `// Regenerate with \`pw-booty-strap generate-ui\`. Change what it expects in ${shownPath(cwd, pageData)}.`,
        '',
        "import { TAGS } from 'pw-booty-strap';",
        ...testImports('PageTests', output, fixtures),
        `import { ${name} } from ${quote(importPath(output, pages))};`,
        `import { PAGE_DATA } from ${quote(importPath(output, pageData))};`,
        ...(record.length === 0 || apiValues === undefined
            ? []
            : [`import { DATA } from ${quote(importPath(output, apiValues))};`]),
        '',
        `const PAGE = new PageTests(${quote(name)}, ${name}, PAGE_DATA.${name});`,
        '',
        ...partLines(input.parts),
        '',
        'test.use(PAGE.use());',
        '',
        'test.beforeEach(() => {',
        '    PAGE.skipListed();',
        '});',
        ...openingTest(input, names),
        ...checkTests(project, input, names),
        ...record,
        ...(project.apiData ? emptyApiTest(input, names) : []),
        ...(project.apiData ? failingApiTest(input, names) : []),
        '',
    ].join('\n');
}

/**
 * Renders the imports of the class that a file calls and of `test`.
 *
 * @param className - The class.
 * @param output - The folder of the generated tests.
 * @param fixtures - The file with the project's `test`, or `undefined` for that of this package.
 * @returns The lines.
 *
 * @internal
 */
export function testImports(
    className: 'LinkTests' | 'PageTests',
    output: string,
    fixtures: string | undefined,
): readonly string[] {
    return fixtures === undefined
        ? [`import { ${className}, test } from ${quote(PACKAGE_FIXTURES)};`]
        : [
              `import { ${className} } from ${quote(PACKAGE_FIXTURES)};`,
              `import { test } from ${quote(importPath(output, fixtures))};`,
          ];
}

/**
 * Renders the settings that a page needs in `page-data.ts`.
 *
 * @param name - The page object.
 * @param found - What a visitor saw.
 * @param signedOut - What somebody without a sign-in saw.
 * @returns The lines, or none when it needs none.
 *
 * @internal
 */
export function pageSettings(
    name: string,
    found: Pick<IPageVisit, 'hidden' | 'whenApiFails' | 'whenEmpty'>,
    signedOut: ISignedOutVisit = {},
): readonly string[] {
    const { hidden = [], whenApiFails, whenEmpty } = found;
    const { needsSignIn = false } = signedOut;
    const lines = [
        ...(hidden.length === 0 ? [] : [`    hiddenAtFirst: ${literal(hidden)},`]),
        ...(whenApiFails === undefined ? [] : [`    whenApiFails: ${quote(whenApiFails)},`]),
        ...(whenEmpty === undefined ? [] : [`    whenEmpty: ${quote(whenEmpty)},`]),
        // `false` is for the user to say: the page may be open by mistake.
        ...(needsSignIn === false ? [] : [`    needsSignIn: ${literal(needsSignIn)},`]),
    ];
    return lines.length === 0 ? [] : [`${keyOf(name)}: {`, ...lines, '},'];
}
