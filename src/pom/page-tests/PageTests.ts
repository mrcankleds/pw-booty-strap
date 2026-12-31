// What the generated UI tests of one page object call.

import { expect, test, type Locator } from '@playwright/test';
import { isRecord, hasUniqueEnding } from '../../lib/values/index.ts';
import { lighthouseSettings, smallScreenWidth } from '../../lib/settings/index.ts';
import { skipTest } from '../../lib/skip-test.ts';
import { TAGS } from '../../tags.ts';
import type { IAccessibilityOptions } from '../accessibility/index.ts';
import type { ILighthouseOptions, TLighthouseDevice } from '../lighthouse/index.ts';
import { neededScores } from '../lighthouse/scores.ts';
import { emptyListsOf } from './empty-api.ts';
import { emptyForm } from './empty-form.ts';
import { failRequestsTo } from './failing-api.ts';
import { tabThrough } from './keyboard.ts';
import { openPage, type IOpenedPage } from './open-page.ts';
import type { TPageClass } from './page-class.ts';
import { endpointOf, listOf } from './page-list.ts';
import { partIsListed, partsOf } from './page-parts.ts';
import { lookSignedOut, signedOutProblems } from './sign-in/index.ts';
import { findSidewaysScroll, makeScreenSmall } from './small-screen.ts';
import type { IAnyPageSettings, IPageTestFixtures } from './types.ts';

/**
 * What `test.use` receives: who opens the page, in a project that has identities.
 *
 * @typeParam TIdentity - Who can open it.
 *
 * @public
 */
export type TPageUse<TIdentity> = unknown extends TIdentity
    ? object
    : {
          /** Who opens the page. Without it, that is the default. */
          readonly identity?: TIdentity;
      };

/**
 * How {@link PageTests.open} treats a missing part.
 *
 * @public
 */
export interface IPageOpenOptions {
    /**
     * Whether a missing part fails the test without stopping it, so that the test still makes its own
     * check.
     *
     * @defaultValue `false`.
     */
    readonly soft?: boolean;
}

/**
 * The generated tests of one page object, together with what `page-data.ts` says about it.
 *
 * @remarks
 * Each generated spec file creates one. A test that cannot run is skipped, with a reason that says
 * what to add to `page-data.ts`.
 *
 * @typeParam TPage - The page object.
 * @typeParam TIdentity - Who can open it, in a project that has identities.
 *
 * @public
 */
export class PageTests<TPage extends object, TIdentity = unknown> {
    /** The name that the page object is exported with. */
    readonly #name: string;
    /** Its class. */
    readonly #pageClass: TPageClass<TPage>;
    /** What `page-data.ts` says about it. */
    readonly #settings: IAnyPageSettings<TIdentity>;
    /** What happened when each page object was opened. */
    readonly #opened = new WeakMap<object, IOpenedPage<TPage>>();

    /**
     * Creates the tests of a page object.
     *
     * @param name - The name that the page object is exported with.
     * @param pageClass - Its class.
     * @param settings - What `page-data.ts` says about it.
     */
    public constructor(
        name: string,
        pageClass: TPageClass<TPage>,
        settings: IAnyPageSettings<TIdentity> = {},
    ) {
        this.#name = name;
        this.#pageClass = pageClass;
        this.#settings = settings;
    }

    /**
     * Says who opens the page. They sign in once, and every test uses that saved login.
     *
     * @returns What to pass to `test.use`.
     */
    public use(): TPageUse<TIdentity> {
        const { identity } = this.#settings;
        // Without an identity, the default of the project stays.
        return identity === undefined ? {} : { identity };
    }

    /**
     * Lists the tags of every test of the page: those that all generated UI tests have, and those that
     * `page-data.ts` gives it.
     *
     * @returns The tags, each once.
     */
    public tags(): string[] {
        return [...new Set([TAGS.layer.ui, TAGS.generated, ...(this.#settings.tags ?? [])])];
    }

    /** Skips a test that `page-data.ts` lists under `skip`. Call it before each test. */
    public skipListed(): void {
        const skip: Readonly<Partial<Record<string, string>>> = this.#settings.skip ?? {};
        const { title } = test.info();
        // The numbers at the end change with the settings, so `page-data.ts` leaves them out.
        const reason = skip[title] ?? skip[title.replace(/ \([^()]*\)$/u, '')];
        if (reason !== undefined) {
            skipTest(reason);
        }
    }

    /**
     * Opens the page as a visitor would, and checks that it shows its parts and throws no error. The
     * parts that `page-data.ts` lists as hidden at first are left out.
     *
     * @param fixtures - The fixtures of the test.
     * @param options - How to treat a missing part.
     * @returns The page object.
     * @throws An `Error` when the visitor ends up elsewhere, the server answers with an error, or a part
     *   is missing.
     */
    public async open(fixtures: IPageTestFixtures, options: IPageOpenOptions = {}): Promise<TPage> {
        const hidden = this.#settings.hiddenAtFirst ?? [];
        const notHidden = (all: readonly string[]): readonly string[] =>
            all.filter((name) => !partIsListed(name, hidden));
        const page = await this.#open(fixtures, notHidden);
        const expected = notHidden([...partsOf(page).keys()]);
        await expect
            .configure({ soft: options.soft ?? false })
            .poll(async () => this.#missing(page, expected), {
                message: `These parts of ${this.#name} should be visible. If one is on the page, it may have lost its label or been renamed: correct the page, or the part in ${this.#name}. If it appears only later, add it to \`hiddenAtFirst\` of ${this.#name} in page-data.ts.`,
            })
            .toEqual([]);
        this.#expectNoErrors(page);
        return page;
    }

    /**
     * Reads the settings for the accessibility test of this page, or skips the test when
     * `page-data.ts` says `accessibility: false`.
     *
     * @returns The settings for `accessibility.check()`.
     */
    public accessibilityOptions(): IAccessibilityOptions {
        const { accessibility = {} } = this.#settings;
        return accessibility === false
            ? skipTest(`page-data.ts turns accessibility off for ${this.#name}.`)
            : accessibility;
    }

    /**
     * Reads the settings for the Lighthouse test of this page, or skips the test when `page-data.ts`
     * says `lighthouse: false`.
     *
     * @returns The settings for `lighthouse.check()`.
     */
    public lighthouseOptions(): ILighthouseOptions {
        const { lighthouse = {} } = this.#settings;
        return lighthouse === false
            ? skipTest(`page-data.ts turns Lighthouse off for ${this.#name}.`)
            : lighthouse;
    }

    /**
     * Names the lowest scores that pass the Lighthouse test of this page, for the title of the test.
     * They come from `ui.lighthouse` in the config and from `page-data.ts`.
     *
     * @param device - How the test looks at the page.
     * @returns The scores, such as ` (performance 50, best practices 80, SEO 80)`. Empty when the config
     *   does not give one answer: it needs this package's `defineConfig`, and projects can differ.
     */
    public scoresNeeded(device: TLighthouseDevice): string {
        const { lighthouse = {} } = this.#settings;
        const own = lighthouse === false ? { [device]: false } : lighthouse;
        const all = lighthouseSettings().map((shared) => neededScores(device, shared, own));
        const [needed = '', ...others] = new Set(all);
        return needed === '' || others.length > 0 ? '' : ` (${needed})`;
    }

    /**
     * Reads the running config's width for the small-screen check, for its title.
     *
     * @returns The width in CSS pixels. Defaults to 320.
     */
    public smallScreenWidth(): number {
        return smallScreenWidth();
    }

    /**
     * Opens the page, makes the screen small, and checks that the page cannot be scrolled
     * sideways then. A part that scrolls in a box of its own, such as a wide table, is fine. The test is
     * skipped when `page-data.ts` says `smallScreens: false`.
     *
     * @remarks
     * WCAG 1.4.10 asks for this at 320 pixels. The page is as wide on a small phone, and on a laptop for
     * somebody who zooms in to 400%.
     *
     * @param fixtures - The fixtures of the test.
     * @param width - The width of the screen, in CSS pixels. Defaults to 320.
     * @throws Whatever {@link PageTests.open} throws, and an `Error` that names what is too wide.
     */
    public async expectFitsSmallScreen(
        fixtures: IPageTestFixtures,
        width: number = this.smallScreenWidth(),
    ): Promise<void> {
        if (this.#settings.smallScreens === false) {
            skipTest(`page-data.ts turns the test of a small screen off for ${this.#name}.`);
        }
        const { browser } = this.#openedPage(await this.open(fixtures));
        await makeScreenSmall(browser, width);
        await expect
            .poll(async () => findSidewaysScroll(browser, width), {
                message: `${this.#name} should not scroll sideways on a screen of ${String(width)} pixels wide. Let its content wrap, or scroll in a box of its own.`,
            })
            .toEqual([]);
    }

    /**
     * Opens the page, goes through it with the Tab key, and checks that this reaches every part that a
     * visitor can use and never gets stuck. The test is skipped when `page-data.ts` says
     * `keyboard: false`, and in WebKit, where Tab leaves out links, as in Safari.
     *
     * @remarks
     * WCAG 2.1.1 and 2.1.2 ask for this. Only parts that are a control count, such as a button, and only
     * when they are visible and not disabled. In a group that the arrow keys move through, such as tabs
     * or radio buttons, one is enough.
     *
     * @param fixtures - The fixtures of the test.
     * @throws Whatever {@link PageTests.open} throws, and an `Error` that names what cannot be reached.
     */
    public async expectWorksWithKeyboard(fixtures: IPageTestFixtures): Promise<void> {
        const { keyboard = true } = this.#settings;
        if (keyboard === false) {
            skipTest(`page-data.ts turns the keyboard test off for ${this.#name}.`);
        }
        const page = await this.open(fixtures);
        const { browser } = this.#openedPage(page);
        if (browser.context().browser()?.browserType().name() === 'webkit') {
            skipTest('In WebKit, as in Safari, the Tab key leaves out links.');
        }
        const parts = partsOf(page);
        const ignored = keyboard === true ? [] : keyboard.ignore;
        for (const name of ignored) {
            this.#checkName([...parts.keys()], name);
        }
        const { missed, stuckAt } = await tabThrough(
            browser,
            new Map([...parts].filter(([name]) => !partIsListed(name, ignored))),
        );
        expect(
            stuckAt,
            `The Tab key should not get stuck on ${this.#name}. Let it leave this element.`,
        ).toBeUndefined();
        expect(
            missed,
            `The Tab key should reach these parts of ${this.#name}. Use an element such as \`button\` or \`a\` with \`href\`, or add \`tabindex="0"\`. If the keyboard has another way, add the part to \`keyboard: { ignore: [] }\` of ${this.#name} in page-data.ts.`,
        ).toEqual([]);
    }

    /**
     * Opens the page, sends its form while it is empty, and checks that each field that `page-data.ts`
     * lists as `form.required` says that it is missing. Text that is filled in already is removed first.
     *
     * @remarks
     * WCAG 1.3.1 and 3.3.1 ask for this. The browser's own message counts, and so does a visible text
     * that appears in the label of the field, or in what its `aria-describedby` or `aria-errormessage`
     * names. A text that is only near the field does not: a screen reader does not read it there.
     *
     * @param fixtures - The fixtures of the test.
     * @throws Whatever {@link PageTests.open} throws, and an `Error` that names the fields without a
     *   message.
     */
    public async expectNamesMissingFields(fixtures: IPageTestFixtures): Promise<void> {
        const { form } = this.#settings;
        if (form === undefined) {
            this.#skipWithout(
                "form: { submit: '…', required: ['…'] }",
                'It is not known how to send the form.',
            );
        }
        const page = await this.open(fixtures);
        const parts = partsOf(page);
        const submit = this.#part(parts, form.submit);
        const findProblems = await emptyForm(
            new Map(form.required.map((name) => [name, this.#part(parts, name)])),
        );
        await expect(
            submit,
            `"${form.submit}" of ${this.#name} should be enabled while the form is empty. Otherwise nothing says which fields are missing.`,
        ).toBeEnabled();
        await submit.click();
        await expect
            .poll(findProblems, {
                message: `${this.#name} should name each missing field when its form is empty. Link each message to its field with \`aria-describedby\`, or let the browser check a field that is \`required\`.`,
            })
            .toEqual([]);
        this.#expectNoErrors(page);
    }

    /**
     * Opens the page without the saved login, and checks that it keeps to itself what `page-data.ts`
     * says in `needsSignIn`: the whole page, or some of its parts.
     *
     * @remarks
     * A page is closed when the visitor is sent elsewhere, is refused with `401`, `403` or `404`, or sees
     * none of its parts. It does not matter what is there instead, such as how the site signs people in.
     *
     * @param fixtures - The fixtures of the test.
     * @throws An `Error` when the page object has no such part, or the site does not answer.
     */
    public async expectNeedsSignIn(fixtures: IPageTestFixtures): Promise<void> {
        const { hiddenAtFirst = [], needsSignIn } = this.#settings;
        if (needsSignIn === undefined) {
            this.#skipWithout(
                'needsSignIn: …',
                'It is not known what somebody without a sign-in may see.',
            );
        }
        if (needsSignIn === false) {
            skipTest(`page-data.ts says that ${this.#name} is for everybody.`);
        }
        const hidden = needsSignIn === true ? [] : needsSignIn;
        const look = await lookSignedOut(this.#pageClass, fixtures, {
            name: this.#name,
            settings: this.#settings,
            waitFor: (all) =>
                needsSignIn === true
                    ? []
                    : all.filter((part) => !partIsListed(part, [...hidden, ...hiddenAtFirst])),
        });
        if (look === undefined) {
            skipTest('This browser cannot open a second window without the saved login.');
        }
        for (const part of hidden) {
            this.#checkName(look.parts, part);
        }
        expect(
            signedOutProblems({ name: this.#name, needsSignIn, hiddenAtFirst }, look),
            `Somebody without a sign-in should not see ${needsSignIn === true ? this.#name : `these parts of ${this.#name}`}. If they may, change \`needsSignIn\` of ${this.#name} in page-data.ts.`,
        ).toEqual([]);
    }

    /**
     * Checks that the page shows a record. It is found with `findRecord` of `page-data.ts`, or else
     * by its first text that no other record has.
     *
     * @param page - The page object, as {@link PageTests.open} gave it.
     * @param record - The record.
     * @throws An `Error` when the page object was not opened by {@link PageTests.open}.
     */
    public async expectRecord(page: TPage, record: unknown): Promise<void> {
        const { findRecord } = this.#settings;
        const opened = this.#openedPage(page);
        const text = Object.values(isRecord(record) ? record : {}).find(hasUniqueEnding);
        if (findRecord === undefined && text === undefined) {
            this.#skipWithout(
                'findRecord: …',
                'The new record has no text of its own to look for.',
            );
        }
        const locator: Locator =
            findRecord === undefined
                ? opened.browser.getByText(text ?? '').first()
                : // `TPageSettings` checks what it gives.
                  ((await Reflect.apply(findRecord, undefined, [page, record])) as Locator);
        await expect(
            locator,
            `${this.#name} should show the new record. If it takes a search or another page to see it, set \`findRecord\` of ${this.#name} in page-data.ts.`,
        ).toBeVisible();
    }

    /**
     * Opens the page while its API fails: every `GET` that it sends to its endpoint answers `500`.
     *
     * @param fixtures - The fixtures of the test.
     * @returns The page object.
     */
    public async openWithFailingApi(fixtures: IPageTestFixtures): Promise<TPage> {
        const { dataFrom, whenApiFails } = this.#settings;
        const endpoint = endpointOf(this.#pageClass, dataFrom);
        if (endpoint === undefined) {
            return this.#skipWithoutSource();
        }
        if (whenApiFails === undefined) {
            return this.#skipWithout(
                "whenApiFails: '…'",
                'It is not known which part tells the visitor that the API failed.',
            );
        }
        const wasCalled = await failRequestsTo(fixtures.web.page, endpoint);
        const page = await this.#open(fixtures, () => [whenApiFails]);
        // A part that is visible from the start ends the wait before a late request is sent.
        await expect
            .poll(wasCalled)
            .toBe(true)
            .catch(() => undefined);
        if (!wasCalled()) {
            this.#skipUncalled(endpoint, 'that request cannot be made to fail');
        }
        return page;
    }

    /**
     * Checks that the page says that its API failed, with the part that `page-data.ts` names as
     * `whenApiFails`.
     *
     * @param page - The page object, as {@link PageTests.openWithFailingApi} gave it.
     */
    public async expectFailureShown(page: TPage): Promise<void> {
        const part = this.#settings.whenApiFails ?? '';
        await expect
            .poll(async () => this.#missing(page, [part]), {
                message: `${this.#name} should show "${part}" when its API fails.`,
            })
            .toEqual([]);
    }

    /**
     * Opens the page while its API has nothing to show: the list in each answer from its endpoint is
     * emptied on its way to the page. The API itself is not changed.
     *
     * @param fixtures - The fixtures of the test.
     * @returns The page object.
     */
    public async openWithEmptyApi(fixtures: IPageTestFixtures): Promise<TPage> {
        const { dataFrom, whenEmpty } = this.#settings;
        const found = listOf(fixtures.web.page, this.#pageClass, dataFrom);
        if (found === undefined) {
            return this.#skipWithoutSource();
        }
        if (whenEmpty === undefined) {
            return this.#skipWithout(
                "whenEmpty: '…'",
                'It is not known which part tells the visitor that there is nothing to show.',
            );
        }
        const { endpoint, list } = found;
        const outcome = await emptyListsOf(fixtures.web.page, endpoint, list);
        const page = await this.#open(fixtures, () => [whenEmpty]);
        await expect
            .poll(async () => (await outcome()).wasEmptied)
            .toBe(true)
            .catch(() => undefined);
        const { wasCalled, wasEmptied } = await outcome();
        if (!wasCalled) {
            this.#skipUncalled(endpoint, 'its list cannot be emptied');
        }
        if (!wasEmptied) {
            const what = list === undefined ? 'did not hold exactly one list' : 'held no list';
            skipTest(
                `The answer to GET ${endpoint} ${what} while ${this.#name} opened, so there was nothing to empty.`,
            );
        }
        return page;
    }

    /**
     * Checks that the page says that there is nothing to show, with the part that `page-data.ts` names
     * as `whenEmpty`. An empty list is neither an error nor a failure of the API.
     *
     * @param page - The page object, as {@link PageTests.openWithEmptyApi} gave it.
     */
    public async expectEmptyShown(page: TPage): Promise<void> {
        const { whenApiFails, whenEmpty = '' } = this.#settings;
        await expect
            .poll(async () => this.#missing(page, [whenEmpty]), {
                message: `${this.#name} should show "${whenEmpty}" when there is nothing to show.`,
            })
            .toEqual([]);
        this.#expectNoErrors(page);
        // Some pages say both in the same place.
        if (whenApiFails !== undefined && whenApiFails !== whenEmpty) {
            expect(
                await this.#missing(page, [whenApiFails]),
                `${this.#name} should not show "${whenApiFails}" when its list is empty, because its API did not fail.`,
            ).toEqual([whenApiFails]);
        }
    }

    /**
     * Finds what happened when a page was opened.
     *
     * @param page - The page object.
     * @returns What happened.
     * @throws An `Error` when it was not opened here.
     */
    #openedPage(page: TPage): IOpenedPage<TPage> {
        const opened = this.#opened.get(page);
        if (opened === undefined) {
            throw new Error(`Open ${this.#name} with \`open\` of its PageTests first.`);
        }
        return opened;
    }

    /**
     * Checks that the page has thrown no error.
     *
     * @param page - The page object.
     */
    #expectNoErrors(page: TPage): void {
        expect(
            this.#opened.get(page)?.errors ?? [],
            `${this.#name} should throw no errors.`,
        ).toEqual([]);
    }

    /**
     * Opens the page.
     *
     * @param fixtures - The fixtures of the test.
     * @param waitFor - Names the parts to wait for.
     * @returns The page object.
     * @throws An `Error` when this is not the page that was asked for, or has no such part.
     */
    async #open(
        fixtures: IPageTestFixtures,
        waitFor: (all: readonly string[]) => readonly string[],
    ): Promise<TPage> {
        const opened = await openPage(this.#pageClass, fixtures, {
            name: this.#name,
            settings: this.#settings,
            waitFor,
        });
        const problem = opened.problem();
        if (problem !== undefined) {
            throw new Error(problem.message);
        }
        // Checked here, because a renamed part is never waited for, so a late request looks missing.
        const parts = partsOf(opened.page);
        for (const name of waitFor([...parts.keys()])) {
            this.#part(parts, name);
        }
        this.#opened.set(opened.page, opened);
        return opened.page;
    }

    /**
     * Finds which parts are not visible.
     *
     * @param page - The page object.
     * @param names - The names of the parts.
     * @returns The names of those that are not.
     * @throws An `Error` when the page object has no such part.
     */
    async #missing(page: TPage, names: readonly string[]): Promise<readonly string[]> {
        const parts = partsOf(page);
        const visible = await Promise.all(
            names.map(async (name) => this.#part(parts, name).isVisible()),
        );
        return names.filter((_name, index) => visible[index] !== true);
    }

    /**
     * Finds a part by its name.
     *
     * @param parts - The parts of the page object.
     * @param name - The name of the part.
     * @returns The locator of the part.
     * @throws An `Error` when the page object has no such part.
     */
    #part(parts: ReadonlyMap<string, Locator>, name: string): Locator {
        const part = parts.get(name);
        return part ?? this.#noPart(name);
    }

    /**
     * Checks that the page object has a part.
     *
     * @param names - The names of its parts.
     * @param name - The name of the part.
     * @throws An `Error` when it has no such part.
     */
    #checkName(names: readonly string[], name: string): void {
        if (!names.includes(name)) {
            this.#noPart(name);
        }
    }

    /**
     * Reports a part that the page object does not have.
     *
     * @param name - Its name.
     * @throws An `Error`, always.
     */
    #noPart(name: string): never {
        throw new Error(
            `${this.#name} has no part "${name}". If it was renamed, run \`pw-booty-strap generate-ui\` again.`,
        );
    }

    /**
     * Skips the running test because the browser never called the page's API.
     *
     * @param endpoint - The endpoint.
     * @param consequence - What cannot be done.
     */
    #skipUncalled(endpoint: string, consequence: string): never {
        skipTest(
            `The browser never asked for ${endpoint} while it opened ${this.#name}, so ${consequence}. The server may have built the page.`,
        );
    }

    /** Skips the running test because nothing says where the page gets its data. */
    #skipWithoutSource(): never {
        this.#skipWithout("dataFrom: '/…'", 'It is not known where the page gets its data.');
    }

    /**
     * Skips the running test because `page-data.ts` lacks something.
     *
     * @param setting - What to add for the page.
     * @param reason - Why it is needed.
     */
    #skipWithout(setting: string, reason: string): never {
        skipTest(`${reason} Add \`${this.#name}: { ${setting} }\` to page-data.ts.`);
    }
}
