import { expect, type Locator } from '@playwright/test';
import { uiWord, type TUiWord } from '../../../lib/settings/index.ts';
import type { TElementInstances } from '../../atoms/types.ts';
import { resolveDefinition } from '../../atoms/util.ts';
import { BaseComponent } from '../../base/index.ts';
import type {
    TActionOptions,
    TAssertionOptions,
    TConfigElements,
    TInferableConfig,
    TUnnamedConfig,
    TRootOnly,
} from '../../base/index.ts';
import {
    ANY_CURRENT_SELECTOR,
    assertUniqueLocatorNames,
    createExtraElements,
} from '../../base/index.ts';
import type { IPaginationConfig, TPaginationLocators } from './types.ts';

/** The fixed control names, which configured element names may not reuse. */
const PAGINATION_CONTROLS = ['previous', 'next', 'first', 'last'] as const;
/** Matches an element whose text is a bare page number. */
const PAGE_NUMBER_PATTERN = /^\d+$/;
/** Matches the first number in a text. */
const FIRST_NUMBER_PATTERN = /\d+/;
/** Elements that can be a page control: links, buttons and the current-page marker. */
const PAGE_CONTROL_SELECTOR = `a, button, ${ANY_CURRENT_SELECTOR}`;

/**
 * Finds a link or button by its accessible name.
 *
 * @param root - The pagination landmark.
 * @param name - The accessible name: all of it, or a pattern.
 * @returns A locator for the matching link or button.
 */
function linkOrButton(root: Locator, name: TUiWord): Locator {
    const options = { name, exact: true };
    return root.getByRole('link', options).or(root.getByRole('button', options));
}

/**
 * A page navigation landmark with previous, next, first and last controls and numbered pages.
 *
 * @remarks
 * `root` is the `nav` landmark. Controls default to the link or button whose accessible name
 * matches "previous", "next", "first" or "last" (case-insensitive); override any of them in the
 * config. Page controls are found by their number. The current page is read from `aria-current`.
 * Controls may be absent or disabled at either end; {@link Pagination.expectFirstPage} and
 * {@link Pagination.expectLastPage} accept `disabled`, `aria-disabled` and absence, but the
 * pagination itself must be on the page. An absent previous or next control counts only when the
 * current page number agrees.
 *
 * @example
 * ```ts
 * const pagination = new Pagination(page.getByRole('navigation', { name: 'Pagination' }));
 * await pagination.goTo(3);
 * await pagination.expectCurrent(3);
 * await pagination.next();
 * ```
 *
 * @typeParam TConfig - The pagination configuration, inferred from the constructor argument.
 * @public
 */
export class Pagination<
    TConfig extends IPaginationConfig = TUnnamedConfig<IPaginationConfig>,
> extends BaseComponent<TPaginationLocators<TConfig>> {
    /** Generic semantic elements generated from the configured element map. */
    public readonly elements: TElementInstances<TConfigElements<TConfig>>;

    /**
     * Creates a pagination component from its landmark alone, with the default controls.
     *
     * @param root - The locator for the pagination `nav` landmark.
     */
    public constructor(root: TRootOnly<TConfig>);
    /**
     * Creates a pagination component from its landmark and a configuration.
     *
     * @param root - The locator for the pagination `nav` landmark.
     * @param config - Control overrides and extra elements.
     * @throws If two entries expose the same locator name.
     */
    public constructor(root: Locator, config: TInferableConfig<TConfig, IPaginationConfig>);
    public constructor(
        root: Locator,
        config: TInferableConfig<IPaginationConfig, IPaginationConfig> = {},
    ) {
        const extra = createExtraElements<TConfig>(root, config);
        assertUniqueLocatorNames('Pagination', [
            ...PAGINATION_CONTROLS.map((name): [string, string] => [name, name]),
            ...extra.sources,
        ]);

        super(root, {
            previous: resolveDefinition(
                root,
                config.previous,
                linkOrButton(root, uiWord('previous', /previous/i)),
            ),
            next: resolveDefinition(root, config.next, linkOrButton(root, uiWord('next', /next/i))),
            first: resolveDefinition(
                root,
                config.first,
                linkOrButton(root, uiWord('first', /first/i)),
            ),
            last: resolveDefinition(root, config.last, linkOrButton(root, uiWord('last', /last/i))),
            ...extra.locators,
        });
        this.elements = extra.elements;
    }

    /**
     * Goes to the next page by clicking the next control, then waits for the current page number
     * to change. When no current page number is shown, it only clicks.
     *
     * @param options - Playwright's click options. With `trial`, nothing is waited for.
     * @throws An assertion error if the shown page number does not change in time. When that is
     * what the test wants, click `locators.next` itself.
     */
    public async next(options?: TActionOptions<'click'>): Promise<void> {
        await this.step('next', options);
    }

    /**
     * Goes to the previous page by clicking the previous control, in the same way as
     * {@link Pagination.next}.
     *
     * @param options - Playwright's click options. With `trial`, nothing is waited for.
     * @throws An assertion error if the shown page number does not change in time.
     */
    public async previous(options?: TActionOptions<'click'>): Promise<void> {
        await this.step('previous', options);
    }

    /**
     * Goes to the first page by clicking the first control.
     *
     * @param options - Playwright's click options.
     */
    public async goToFirst(options?: TActionOptions<'click'>): Promise<void> {
        await this.locators.first.click(options);
    }

    /**
     * Goes to the last page by clicking the last control.
     *
     * @param options - Playwright's click options.
     */
    public async goToLast(options?: TActionOptions<'click'>): Promise<void> {
        await this.locators.last.click(options);
    }

    /**
     * Goes to a numbered page by clicking its link or button.
     *
     * @param page - The page number, matched against the accessible name ("3" or "Page 3").
     * @param options - Playwright's click options.
     * @throws A Playwright `TimeoutError` if no such page control is visible.
     */
    public async goTo(page: number, options?: TActionOptions<'click'>): Promise<void> {
        await this.pageControl(page).click(options);
    }

    /**
     * Reads the current page number from the element marked `aria-current`. Reads once.
     *
     * @returns The current page number.
     * @throws If no current page is marked or its text is not a number.
     */
    public async currentPage(): Promise<number> {
        const text = (await this.root.locator(ANY_CURRENT_SELECTOR).first().innerText()).trim();
        const match = FIRST_NUMBER_PATTERN.exec(text);
        if (match === null) {
            throw new Error(`The current page "${text}" is not a page number.`);
        }
        return Number(match[0]);
    }

    /**
     * Asserts the current page, retrying until it matches or the timeout passes.
     *
     * @remarks
     * Only the element marked `aria-current` is matched, by its accessible name or its text.
     *
     * @param page - The expected page number.
     * @param options - How long to retry.
     * @throws An assertion error if the page still differs at the timeout.
     */
    public async expectCurrent(page: number, options?: TAssertionOptions): Promise<void> {
        const marker = this.root.locator(ANY_CURRENT_SELECTOR);
        const current = this.pageControl(page)
            .and(marker)
            .or(marker.filter({ hasText: this.pageName(page) }));
        await expect(current.first(), `Page ${String(page)} is not current`).toBeAttached(options);
    }

    /**
     * Asserts that the previous control (and first, if present) is disabled or absent.
     *
     * @remarks
     * When there is no previous control at all, the current page number must also be 1.
     *
     * @param options - How long to retry each check.
     * @throws An assertion error if the pagination is not on the page, or a backwards control is
     * still available, at the timeout.
     */
    public async expectFirstPage(options?: TAssertionOptions): Promise<void> {
        await this.expectOnPage(options);
        await expect
            .poll(async () => await this.endProblem('previous', 'first'), { ...options })
            .toBe('');
    }

    /**
     * Asserts that the next control (and last, if present) is disabled or absent.
     *
     * @remarks
     * When there is no next control at all, the current page must also be the highest page number
     * shown.
     *
     * @param options - How long to retry each check.
     * @throws An assertion error if the pagination is not on the page, or a forwards control is
     * still available, at the timeout.
     */
    public async expectLastPage(options?: TAssertionOptions): Promise<void> {
        await this.expectOnPage(options);
        await expect
            .poll(async () => await this.endProblem('next', 'last'), { ...options })
            .toBe('');
    }

    /**
     * Reads the highest visible page number. Reads once.
     *
     * @returns The highest numbered page control's number, or `0` when there are none.
     */
    public async pageCount(): Promise<number> {
        const texts = await this.root.locator(PAGE_CONTROL_SELECTOR).allInnerTexts();
        return Math.max(
            0,
            ...texts
                .map((text) => text.trim())
                .filter((text) => PAGE_NUMBER_PATTERN.test(text))
                .map(Number),
        );
    }

    /**
     * Requires the pagination to be on the page, so that absent controls cannot pass on their own.
     *
     * @param options - How long to retry.
     */
    private async expectOnPage(options?: TAssertionOptions): Promise<void> {
        await expect(this.root, 'Pagination is not on the page').toBeAttached(options);
    }

    /**
     * Matches the accessible name or text of one page number.
     *
     * @param page - The page number.
     * @returns A pattern for "3", "Page 3" or "Go to page 3", with any surrounding whitespace.
     */
    private pageName(page: number): RegExp {
        return new RegExp(`^\\s*(?:(?:go to )?page\\s*)?${String(page)}\\s*$`, 'i');
    }

    /**
     * Finds the control for one page number.
     *
     * @param page - The page number.
     * @returns A locator for the page's link or button.
     */
    private pageControl(page: number): Locator {
        return linkOrButton(this.root, this.pageName(page));
    }

    /**
     * Reads the current page number without waiting for it.
     *
     * @returns The number, or `undefined` when no current page number is shown.
     */
    private async shownPage(): Promise<number | undefined> {
        const [text = ''] = await this.root.locator(ANY_CURRENT_SELECTOR).allInnerTexts();
        const match = FIRST_NUMBER_PATTERN.exec(text);
        return match === null ? undefined : Number(match[0]);
    }

    /**
     * Clicks a previous or next control and waits for a shown page number to change.
     *
     * @param name - Which control.
     * @param options - Playwright's click options.
     */
    private async step(
        name: 'previous' | 'next',
        options?: TActionOptions<'click'>,
    ): Promise<void> {
        const before = await this.shownPage();
        await this.locators[name].click(options);
        if (before !== undefined && options?.trial !== true) {
            // A page that is still loading shows no number, which is not a change.
            await expect
                .poll(async () => (await this.shownPage()) ?? before, {
                    message: `The current page did not change. If the test expects that, click \`locators.${name}\` itself: \`locators.${name}.click()\`.`,
                })
                .not.toBe(before);
        }
    }

    /**
     * Says why a control can still be used, reading once and without waiting for it.
     *
     * @param name - Which control.
     * @returns The reason, or `''` when it is disabled or absent.
     */
    private async controlProblem(name: (typeof PAGINATION_CONTROLS)[number]): Promise<string> {
        const [control] = await this.locators[name].elementHandles();
        if (control === undefined) {
            return '';
        }
        try {
            return (await control.isDisabled())
                ? ''
                : `The \`${name}\` control is still available.`;
        } catch {
            // It was removed between the two reads, so the next try decides.
            return `The \`${name}\` control was replaced while it was read.`;
        }
    }

    /**
     * Says why the pagination does not look to be at one end, reading once.
     *
     * @param step - The previous or next control.
     * @param jump - The first or last control.
     * @returns The reason, or `''` when it is at that end.
     */
    private async endProblem(step: 'previous' | 'next', jump: 'first' | 'last'): Promise<string> {
        for (const name of [step, jump]) {
            const problem = await this.controlProblem(name);
            if (problem !== '') {
                return problem;
            }
        }
        if ((await this.locators[step].count()) > 0) {
            return '';
        }
        const current = await this.shownPage();
        if (current === undefined) {
            return `No \`${step}\` control and no current page number were found. Configure the \`${step}\` locator.`;
        }
        const end = step === 'previous' ? 1 : await this.pageCount();
        return current === end
            ? ''
            : `No \`${step}\` control was found, but the current page is ${String(current)}. Configure the \`${step}\` locator.`;
    }
}
