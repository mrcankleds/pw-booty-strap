// Renders the generated tests of one page object.

import { GENERATED_MARKER, importPath, keyOf, literal, quote } from '../../generate/index.ts';
import type { IPageApi, IPageVisit, ISignedOutVisit } from '../../lib/settings/index.ts';
import type { TLighthouseDevice } from '../../pom/lighthouse/index.ts';
import type { TPageTestTitle } from '../../pom/page-tests/index.ts';
import type { TTagPath } from '../../tags.ts';
import { PACKAGE_FIXTURES, shownPath, type IUiProject } from '../project-files.ts';
import type { TUiTestKind } from '../settings.ts';

/** What creates the record of a test, from the generated values of the API. */
const RECORD_MAKER = 'DATA.createItem';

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
    /** Whether `page-data.ts` asks for a test of its form. */
    readonly hasForm?: boolean | undefined;
    /** The file with the generated values of that API, when there is one. */
    readonly apiValues: string | undefined;
}

/** The start of a title that ends with a device. */
type TStartOf<TTitle> = TTitle extends `${infer TStart} ${TLighthouseDevice}` ? TStart : never;

/** One test of a page, before it is known whether the page gets it. */
interface IPageTest {
    /** The setting that turns it off. Without one, every page gets it. */
    readonly kind?: TUiTestKind;
    /** Whether it makes sense for this page. Defaults to `true`. */
    readonly suits?: boolean;
    /** Its title, or the start of it when it runs `on` several devices. */
    readonly title: TPageTestTitle | TStartOf<TPageTestTitle>;
    /** The numbers that it needs, which end the title. In a test that runs `on` devices, a template. */
    readonly numbers?: string;
    /** Where its own tags are in `TAGS`. */
    readonly tags: readonly TTagPath[];
    /** The fixture that it needs besides those that open the page. */
    readonly fixture?: 'accessibility' | 'lighthouse';
    /** The devices that it runs on, once for each, as `device`. */
    readonly on?: readonly TLighthouseDevice[];
    /** Its lines. */
    readonly steps: readonly string[];
}

/** Where one level of a block starts. */
const INDENT = '    ';

/**
 * Moves lines into a block.
 *
 * @param lines - The lines.
 * @returns The lines, indented by one level.
 */
function indented(lines: readonly string[]): readonly string[] {
    return lines.map((line) => (line === '' ? '' : `${INDENT}${line}`));
}

/**
 * Renders one test, or the loop that runs it for each device.
 *
 * @param test - The test.
 * @param openedWith - The names of the fixtures that open the page.
 * @returns The lines, with an empty one before them.
 */
function testLines(test: IPageTest, openedWith: readonly string[]): readonly string[] {
    const { title, numbers = '', tags, fixture, on, steps } = test;
    const names = [...openedWith, ...(fixture === undefined ? [] : [fixture])].join(', ');
    const own = tags.map((tag) => `TAGS.${tag}`).join(', ');
    const details = tags.length === 0 ? '' : ` { tag: ${tags.length === 1 ? own : `[${own}]`} },`;
    const device = on === undefined ? '' : ` \${device}`;
    const shown =
        device === '' && numbers === '' ? quote(title) : `\`${title}${device}${numbers}\``;
    const lines = [`test(${shown},${details} async ({ ${names} }) => {`, ...indented(steps), '});'];
    return on === undefined
        ? ['', ...lines]
        : ['', `for (const device of ${literal(on)} as const) {`, ...indented(lines), '}'];
}

/**
 * Whether the test of a new record can be written: the page's API can both add and list, its path needs
 * no identifier, and there are values to create a record with.
 *
 * @param input - The page object.
 * @returns `true` when it can.
 */
function canCreate(input: IPageTestInput): boolean {
    const { api, apiValues } = input;
    return (
        apiValues !== undefined &&
        api?.endpoint.includes('{') === false &&
        ['post', 'get'].every((method) => api.methods.includes(method))
    );
}

/**
 * Whether a page shows a list that can be emptied.
 *
 * @param input - The page object.
 * @returns `true` when it does.
 */
function hasList(input: IPageTestInput): boolean {
    const { api, dataFrom, hadNoList } = input;
    return dataFrom === undefined
        ? // Only the client of a list has it.
          api?.methods.includes('filterBy') === true
        : hadNoList !== true;
}

/**
 * Lists every test that a page can have. Those that need the page as a visitor sees it open it with
 * `PAGE.open`, which also checks that it shows its parts: a page that is still loading, or that shows
 * nothing, has few problems to find.
 *
 * @param input - The page object.
 * @param fixtures - The fixtures that open the page, as source text.
 * @returns The tests, in the order of the file.
 */
function testsOf(input: IPageTestInput, fixtures: string): readonly IPageTest[] {
    const { api, dataFrom, hasForm, needsSignIn, parts } = input;
    const endpoint = api?.endpoint ?? '';
    return [
        {
            title: parts.length > 0 ? 'opens and shows its parts' : 'opens',
            tags: ['run.smoke', 'run.noChanges'],
            steps: [`await PAGE.open(${fixtures});`],
        },
        {
            kind: 'accessibility',
            title: 'has no accessibility problems',
            tags: ['check.accessibility', 'run.noChanges'],
            fixture: 'accessibility',
            steps: [
                'const options = PAGE.accessibilityOptions();',
                // A part that lost its label is what the check is for, so it must not stop the test.
                `await PAGE.open(${fixtures}, { soft: true });`,
                '',
                'await accessibility.check(undefined, options);',
            ],
        },
        {
            // One of the accessibility rules, which needs only one browser as well.
            kind: 'smallScreens',
            title: 'fits on a small screen',
            numbers: ` (\${PAGE.smallScreenWidth()} pixels wide)`,
            tags: ['check.accessibility', 'run.noChanges'],
            steps: [`await PAGE.expectFitsSmallScreen(${fixtures});`],
        },
        {
            kind: 'keyboard',
            title: 'can be used with only a keyboard',
            tags: ['check.accessibility', 'run.noChanges'],
            steps: [`await PAGE.expectWorksWithKeyboard(${fixtures});`],
        },
        {
            // It presses a button, so only `page-data.ts` turns it on, for one page at a time.
            suits: hasForm === true,
            title: 'names the missing fields when its form is empty',
            tags: ['check.accessibility', 'check.negative'],
            steps: [`await PAGE.expectNamesMissingFields(${fixtures});`],
        },
        {
            // One title for the whole page and for some parts: `page-data.ts` says which, and may change.
            kind: 'signIn',
            suits: needsSignIn === true,
            title: 'needs a sign-in',
            tags: ['check.negative', 'run.noChanges'],
            steps: [`await PAGE.expectNeedsSignIn(${fixtures});`],
        },
        {
            kind: 'lighthouse',
            title: 'meets its minimum Lighthouse scores on',
            // Read when the test runs, so that the title is right after a change to the config.
            numbers: `\${PAGE.scoresNeeded(device)}`,
            tags: ['check.performance', 'run.noChanges'],
            fixture: 'lighthouse',
            on: ['desktop', 'mobile'],
            steps: [
                'const options = PAGE.lighthouseOptions();',
                `await PAGE.open(${fixtures});`,
                '',
                'await lighthouse.check(options, device);',
            ],
        },
        {
            kind: 'apiData',
            suits: canCreate(input),
            title: `shows a new record of ${endpoint}`,
            tags: [],
            steps: [
                `const record = await ${RECORD_MAKER}(${quote(endpoint)}, { api });`,
                `const page = await PAGE.open(${fixtures});`,
                '',
                'await PAGE.expectRecord(page, record);',
            ],
        },
        {
            kind: 'apiData',
            suits: hasList(input),
            title: 'shows a message when its list is empty',
            tags: ['run.noChanges'],
            steps: [
                `const page = await PAGE.openWithEmptyApi(${fixtures});`,
                '',
                'await PAGE.expectEmptyShown(page);',
            ],
        },
        {
            kind: 'apiData',
            suits: readsData(api, dataFrom),
            title: 'shows a message when its API fails',
            tags: ['check.negative', 'run.noChanges'],
            steps: [
                `const page = await PAGE.openWithFailingApi(${fixtures});`,
                '',
                'await PAGE.expectFailureShown(page);',
            ],
        },
    ];
}

/**
 * Whether it is known where a page reads its data.
 *
 * @param api - The endpoint that it uses.
 * @param dataFrom - The address that `page-data.ts` gives.
 * @returns `true` when either says so.
 */
function readsData(api: IPageApi | undefined, dataFrom: string | undefined): boolean {
    return dataFrom !== undefined || api?.methods.includes('get') === true;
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
    const { cwd, output, pages, pageData, fixtures, kinds } = project;
    const openedWith = project.hasApi ? ['web', 'api'] : ['web'];
    const tests = testsOf(input, `{ ${openedWith.join(', ')} }`)
        .filter(({ kind, suits = true }) => suits && (kind === undefined || kinds.has(kind)))
        .flatMap((test) => testLines(test, openedWith));
    const usesValues = tests.some((line) => line.includes(RECORD_MAKER));

    return [
        GENERATED_MARKER,
        `// Regenerate with \`pw-booty-strap generate-ui\`. Change what it expects in ${shownPath(cwd, pageData)}.`,
        '',
        "import { TAGS } from 'pw-booty-strap';",
        ...testImports('PageTests', output, fixtures),
        `import { ${name} } from ${quote(importPath(output, pages))};`,
        `import { PAGE_DATA } from ${quote(importPath(output, pageData))};`,
        ...(usesValues && apiValues !== undefined
            ? [`import { DATA } from ${quote(importPath(output, apiValues))};`]
            : []),
        '',
        `const PAGE = new PageTests(${quote(name)}, ${name}, PAGE_DATA.${name});`,
        '',
        'test.use(PAGE.use());',
        '',
        'test.beforeEach(() => {',
        `${INDENT}PAGE.skipListed();`,
        '});',
        '',
        `test.describe(${quote(name)}, { tag: PAGE.tags() }, () => {`,
        // Without the empty line before the first test.
        ...indented(tests.slice(1)),
        '});',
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
