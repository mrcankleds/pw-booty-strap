import type { Locator } from '@playwright/test';
import { Element } from '../../atoms/Element.ts';
import { Link } from '../../atoms/index.ts';
import type { TElementInstances } from '../../atoms/types.ts';
import { appearsWithin, createRoleElement, resolveDefinition } from '../../atoms/util.ts';
import {
    assertUniqueLocatorNames,
    BaseComponent,
    createExtraElements,
    expectExactText,
    expectPartialText,
} from '../../base/index.ts';
import type {
    TAssertionOptions,
    TConfigElements,
    TInferableConfig,
    TUnnamedConfig,
    TRootOnly,
} from '../../base/index.ts';
import type { ICardConfig, TCardLocators } from './types.ts';

/** How long {@link Card.open} waits for the link to appear before reporting there is none. */
const LINK_WAIT_MS = 2000;

/**
 * A content card: a title, a primary link and any extra elements you name.
 *
 * @remarks
 * Without configuration the title is the first heading in the card and the primary link is the
 * first link in the card (usually the link inside the title). Set `title` or `link` when the
 * markup differs, or when the first link is not the one that opens the card.
 *
 * @example
 * ```ts
 * const card = new Card(page.getByTestId('product'), {
 *     elements: {
 *         price: (scope) => scope.locator('.price'),
 *         addToCart: button('Add to cart'),
 *     },
 * });
 * await card.expectTitle('Blue kettle');
 * await card.elements.addToCart.click();
 * await card.open();
 * ```
 *
 * @typeParam TConfig - The card configuration, inferred from the constructor argument.
 * @public
 */
export class Card<TConfig extends ICardConfig = TUnnamedConfig<ICardConfig>> extends BaseComponent<
    TCardLocators<TConfig>
> {
    /** The card title element. */
    public readonly heading: Element;
    /** The primary link that {@link Card.open} follows. */
    public readonly link: Link;
    /** Generic semantic elements generated from the configured element map. */
    public readonly elements: TElementInstances<TConfigElements<TConfig>>;

    /**
     * Creates a card that uses the default title and link, with no extra elements.
     *
     * @param root - The locator for the card's outermost element.
     */
    public constructor(root: TRootOnly<TConfig>);
    /**
     * Creates a card from its container and a configuration.
     *
     * @param root - The locator for the card's outermost element.
     * @param config - The optional title and link overrides and extra elements.
     * @throws If two entries expose the same locator name.
     */
    public constructor(root: Locator, config: TInferableConfig<TConfig, ICardConfig>);
    public constructor(root: Locator, config: TInferableConfig<ICardConfig, ICardConfig> = {}) {
        const title = resolveDefinition(root, config.title, root.getByRole('heading').first());
        const link =
            config.link === undefined
                ? new Link(root.getByRole('link').first())
                : createRoleElement(root, 'link', config.link, (locator) => new Link(locator));
        const extra = createExtraElements<TConfig>(root, config);
        assertUniqueLocatorNames('Card', [['title', 'title'], ['link', 'link'], ...extra.sources]);

        super(root, { title, link: link.locator, ...extra.locators });
        this.heading = new Element(title);
        this.link = link;
        this.elements = extra.elements;
    }

    /**
     * Reads the title text. Reads once and does not retry.
     *
     * @returns The title's rendered text.
     * @throws A Playwright `TimeoutError` if the title does not exist in time.
     */
    public async title(): Promise<string> {
        return await this.heading.text();
    }

    /**
     * Asserts that the title contains the text, retrying until it does.
     *
     * @param text - The text, or pattern, the title is expected to contain.
     * @param options - How long to retry.
     * @throws An assertion error if the text is still missing at the timeout.
     */
    public async expectTitle(text: string | RegExp, options?: TAssertionOptions): Promise<void> {
        await expectPartialText(this.locators.title, text, options);
    }

    /**
     * Asserts that the whole title matches, retrying until it does.
     *
     * @remarks
     * A regular expression matches part of the title unless it has `^` and `$`.
     *
     * @param text - The whole title or a pattern.
     * @param options - How long to retry.
     * @throws An assertion error if the title still differs at the timeout.
     */
    public async expectExactTitle(
        text: string | RegExp,
        options?: TAssertionOptions,
    ): Promise<void> {
        await expectExactText(this.locators.title, text, options);
    }

    /**
     * Follows the card's primary link by clicking it.
     *
     * @remarks
     * The primary link is the configured `link`, otherwise the first link in the card. A card
     * that renders its link a moment late is waited for, up to two seconds, before the missing
     * link is reported. The click is made once and never retried.
     *
     * @throws If the card has no link, or a Playwright `TimeoutError` if it is not actionable.
     */
    public async open(): Promise<void> {
        await this.root.waitFor({ state: 'attached' });
        if (!(await appearsWithin(this.link.locator, LINK_WAIT_MS))) {
            throw new Error(
                'Card has no link to open. Configure one with the `link` option, or add a link to the card.',
            );
        }
        await this.link.click();
    }
}
