import type { AxeBuilder } from '@axe-core/playwright';
import {
    expect,
    type FrameLocator,
    type Locator,
    type Page,
    type TestInfo,
} from '@playwright/test';
import { isLocator } from '../locator-options.ts';
import { inMode } from './modes.ts';
import {
    failingProblems,
    onlyInMode,
    problemMessage,
    safePageUrl,
    safeSelector,
    type IProblem,
} from './problems.ts';
import type {
    IAccessibilityOptions,
    IKnownAccessibilityProblem,
    TAccessibilityMode,
    TAccessibilityStandard,
} from './types.ts';

/** The rules that are checked unless the options say otherwise. */
const DEFAULT_STANDARDS: readonly TAccessibilityStandard[] = [
    'wcag2a',
    'wcag2aa',
    'wcag21a',
    'wcag21aa',
    'wcag22aa',
];

/** The attribute that marks the part of a page to check, while axe runs. axe takes only selectors. */
const SCOPE_ATTRIBUTE = 'data-accessibility-check';

/** The package that runs axe in Playwright. */
const AXE_PACKAGE = '@axe-core/playwright';

/**
 * Part of a page: a locator, or anything that has one, such as a component or an element of a page
 * object.
 *
 * @public
 */
export type TAccessibilityScope =
    | Locator
    | {
          /** The outermost element of a component. */
          readonly root: Locator;
      }
    | {
          /** The locator of an element. */
          readonly locator: Locator;
      };

/** What is used of an element inside the page, where the code of a check has no DOM types. */
interface IPageElement {
    /** Finds the nearest element that matches, from this one outwards. */
    readonly closest: (selector: string) => object | null;
    /** Removes an attribute. */
    readonly removeAttribute: (name: string) => void;
    /** Sets an attribute. */
    readonly setAttribute: (name: string, value: string) => void;
}

/**
 * Finds the locator of a part of a page.
 *
 * @param scope - The part.
 * @returns Its locator.
 */
function locatorOf(scope: TAccessibilityScope): Locator {
    if (isLocator(scope)) {
        return scope;
    }
    return 'root' in scope ? scope.root : scope.locator;
}

/**
 * Loads axe, which only projects that check accessibility have, and prepares it for a page.
 *
 * @param page - The page.
 * @returns What runs axe on the page.
 * @throws An `Error` that says what to install when it is missing.
 */
async function axeFor(page: Page): Promise<AxeBuilder> {
    try {
        const axe = await import('@axe-core/playwright');
        return new axe.AxeBuilder({ page });
    } catch (error: unknown) {
        if (error instanceof Error && error.message.includes(AXE_PACKAGE)) {
            throw new Error(
                `Accessibility checks need ${AXE_PACKAGE}. Install it with \`npm install --save-dev ${AXE_PACKAGE}\`, or leave the checks out.`,
                { cause: error },
            );
        }
        throw error;
    }
}

/**
 * Finds which known problems cover an element that breaks a rule.
 *
 * @param page - The page.
 * @param rule - The rule.
 * @param path - A selector for each frame on the way to the element, then one for the element.
 * @param known - The known problems.
 * @returns The positions of those that cover it.
 */
async function knownAt(
    page: Page,
    rule: string,
    path: readonly string[],
    known: readonly IKnownAccessibilityProblem[],
): Promise<readonly number[]> {
    const relevant = [...known.entries()].filter(([, problem]) => problem.rule === rule);
    const targets = relevant.flatMap(([, { target }]) => target ?? []);
    const frame = path
        .slice(0, -1)
        .reduce<Page | FrameLocator>((outer, step) => outer.frameLocator(`css=${step}`), page);
    // Playwright's own CSS engine, because it looks inside shadow roots too.
    const covering =
        targets.length === 0
            ? []
            : await frame
                  .locator(`css=${path.at(-1) ?? ''}`)
                  .evaluateAll(
                      ([element]: readonly IPageElement[], wanted: readonly string[]) =>
                          wanted.filter((target) => (element?.closest(target) ?? null) !== null),
                      targets,
                  );
    return relevant
        .filter(([, { target }]) => target === undefined || covering.includes(target))
        .map(([index]) => index);
}

/**
 * Checks pages for accessibility problems with [axe](https://github.com/dequelabs/axe-core): the
 * `accessibility` fixture.
 *
 * @remarks
 * A check finds only some problems, those that a program can see, such as missing labels and weak
 * contrast. It does not replace trying a page with a keyboard and a screen reader.
 *
 * @example
 * ```ts
 * import { TAGS } from 'pw-booty-strap';
 * import { test } from 'pw-booty-strap/pom';
 *
 * test('the basket is accessible', { tag: [TAGS.check.accessibility] }, async ({ web, accessibility }) => {
 *     const shop = await web.open(ShopPage);
 *     await shop.header.basketButton.click();
 *
 *     await accessibility.check(shop.basket);
 * });
 * ```
 *
 * @public
 */
export class AccessibilityFixture {
    /** The page that is checked. */
    readonly #page: Page;
    /** The running test, whose report gets the results. */
    readonly #testInfo: TestInfo;
    /** The options of the config. */
    readonly #options: IAccessibilityOptions;

    /**
     * Creates the fixture.
     *
     * @param page - The page to check.
     * @param testInfo - The running test.
     * @param options - The `accessibilityOptions` of the test.
     */
    public constructor(page: Page, testInfo: TestInfo, options: IAccessibilityOptions = {}) {
        this.#page = page;
        this.#testInfo = testInfo;
        this.#options = options;
    }

    /**
     * Checks the page as it is now, or one part of it.
     *
     * @remarks
     * Everything that axe finds is attached to the report as `accessibility.json`, also what does not
     * fail the check. A dialog or a menu is checked only while it is open, so open it first: a
     * part that is not visible is refused.
     *
     * Reports are shared, so they leave out what can be private: the HTML of the elements, the values of
     * attributes in their selectors, and the query of the address.
     *
     * @param scope - The part to check. Leave it out for the whole page.
     * @param options - Settings for this check, over those of the config.
     * @returns Nothing. It passes when there is no problem as bad as `failOn`, other than known ones.
     * @throws An `Error` that lists the problems, or that says how to install axe, or an assertion
     * error if the part to check is not visible.
     */
    public async check(
        scope?: TAccessibilityScope,
        options: IAccessibilityOptions = {},
    ): Promise<void> {
        const {
            failOn = 'serious',
            standards = DEFAULT_STANDARDS,
            modes = [],
            known: added = [],
        } = { ...this.#options, ...options };
        const configured = options.known === undefined ? [] : (this.#options.known ?? []);
        const known = [...configured, ...added];

        const problems = await this.#findInModes(modes, async () =>
            this.#findProblems(scope, standards, known),
        );
        const url = safePageUrl(this.#page.url());
        await this.#testInfo.attach('accessibility.json', {
            body: JSON.stringify({ url, failOn, standards, modes, problems }, null, 2),
            contentType: 'application/json',
        });
        this.#noteSolved(options.known ?? [], configured.length, problems);

        const failing = failingProblems(problems, failOn);
        if (failing.length > 0) {
            throw new Error(problemMessage(failing, url));
        }
    }

    /**
     * Looks for problems in the page's usual colours, and then in others.
     *
     * @param modes - The other colours.
     * @param find - Looks for problems in the page as it is.
     * @returns Everything that was found, each thing once.
     */
    async #findInModes(
        modes: readonly TAccessibilityMode[],
        find: () => Promise<readonly IProblem[]>,
    ): Promise<readonly IProblem[]> {
        const usual = await find();
        const problems = [...usual];
        // One after the other, because they all change the same page.
        for (const mode of new Set(modes)) {
            const found = await inMode(this.#page, mode, find);
            problems.push(...onlyInMode(mode, found, usual));
        }
        return problems;
    }

    /**
     * Runs axe.
     *
     * @param scope - The part to check, or the whole page.
     * @param standards - The rules to check.
     * @param known - The known problems.
     * @returns Everything that it found.
     */
    async #findProblems(
        scope: TAccessibilityScope | undefined,
        standards: readonly TAccessibilityStandard[],
        known: readonly IKnownAccessibilityProblem[],
    ): Promise<readonly IProblem[]> {
        const builder = (await axeFor(this.#page)).withTags([...standards]);
        const part = scope === undefined ? undefined : locatorOf(scope);
        if (part !== undefined) {
            // axe skips hidden content, so a hidden part would pass without being checked.
            await expect(part, 'The part to check is not visible. Open it first.').toBeVisible();
        }
        await part?.evaluate((element: IPageElement, name) => {
            element.setAttribute(name, '');
        }, SCOPE_ATTRIBUTE);
        try {
            if (part !== undefined) {
                builder.include(`[${SCOPE_ATTRIBUTE}]`);
            }
            const { violations } = await builder.analyze();
            return await Promise.all(
                violations.map(async ({ id, help, helpUrl, impact, nodes }) => ({
                    rule: id,
                    help,
                    helpUrl,
                    impact,
                    elements: await Promise.all(
                        nodes.map(async ({ target: path }) => {
                            // One entry for each frame; an entry with several leads through
                            // shadow roots, which one CSS selector covers.
                            const steps = path.map((step) => [step].flat().join(' '));
                            const knownAs = await knownAt(this.#page, id, steps, known);
                            return { target: safeSelector(steps.join(' ')), knownAs };
                        }),
                    ),
                })),
            );
        } finally {
            await part?.evaluate((element: IPageElement, name) => {
                element.removeAttribute(name);
            }, SCOPE_ATTRIBUTE);
        }
    }

    /**
     * Notes in the report which known problems of this check are gone, so that their entries can go
     * too. Those of the config are left out, because they may be about another page.
     *
     * @param known - The known problems of this check.
     * @param offset - Their position among all known problems.
     * @param problems - What axe found.
     */
    #noteSolved(
        known: readonly IKnownAccessibilityProblem[],
        offset: number,
        problems: readonly IProblem[],
    ): void {
        const found = new Set(
            problems.flatMap(({ elements }) => elements.flatMap(({ knownAs }) => knownAs)),
        );
        for (const [index, { rule, target }] of known.entries()) {
            if (!found.has(offset + index)) {
                const place = target === undefined ? '' : ` at ${target}`;
                this.#testInfo.annotations.push({
                    type: 'accessibility',
                    description: `The known problem "${rule}"${place} is gone. Remove it from \`known\`.`,
                });
            }
        }
    }
}
