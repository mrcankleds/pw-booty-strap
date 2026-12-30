// The options of accessibility checks.

/**
 * How much a problem gets in somebody's way, as axe rates it, from least to most.
 *
 * @public
 */
export type TAccessibilityImpact = 'minor' | 'moderate' | 'serious' | 'critical';

/**
 * A set of axe rules: the levels of the Web Content Accessibility Guidelines (WCAG), or
 * `best-practice` for advice that no guideline requires. Any other tag of axe works too.
 *
 * @public
 */
export type TAccessibilityStandard =
    | 'wcag2a'
    | 'wcag2aa'
    | 'wcag2aaa'
    | 'wcag21a'
    | 'wcag21aa'
    | 'wcag22aa'
    | 'best-practice'
    // Keeps the names above in the editor's completions, while any text is accepted.
    | (string & Record<never, never>);

/**
 * Colours that a site may have besides its usual ones: `dark` when the visitor's system prefers a dark
 * screen (`prefers-color-scheme: dark`), and `high-contrast` when it asks for more contrast
 * (`prefers-contrast: more`).
 *
 * @public
 */
export type TAccessibilityMode = 'dark' | 'high-contrast';

/**
 * Every mode, to check a config with.
 *
 * @internal
 */
export const ACCESSIBILITY_MODES = [
    'dark',
    'high-contrast',
] as const satisfies readonly TAccessibilityMode[];

/**
 * A problem that does not fail a check for now, because it is known.
 *
 * @public
 */
export interface IKnownAccessibilityProblem {
    /** The axe rule, such as `color-contrast`. The message of a failed check names it. */
    readonly rule: string;
    /**
     * A CSS selector for the elements that have the problem, or that contain those that do. Without
     * it, the rule is ignored everywhere. Inside a frame, it is matched within the frame's own
     * document.
     */
    readonly target?: string;
    /** Why it is not solved yet, such as a ticket. */
    readonly reason: string;
}

/**
 * The settings of accessibility checks: `ui.accessibility` in `playwright.config.ts`,
 * `accessibilityOptions` in `test.use()`, or options for one call of `accessibility.check()`.
 *
 * @public
 */
export interface IAccessibilityOptions {
    /**
     * The least bad problem that fails the check. It fails on anything worse as well. `"never"` only
     * reports.
     *
     * @defaultValue `"serious"`
     */
    readonly failOn?: TAccessibilityImpact | 'never';
    /**
     * Which rules to check.
     *
     * @defaultValue `['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa']`, which is WCAG 2.0,
     * 2.1 and 2.2 at levels A and AA.
     */
    readonly standards?: readonly TAccessibilityStandard[];
    /**
     * Other colours to check the page in as well, for sites that change theirs when a visitor's system
     * asks for it. A problem that the page has in any colours is reported once.
     *
     * @defaultValue `[]`
     */
    readonly modes?: readonly TAccessibilityMode[];
    /**
     * Problems that do not fail the check. Those of a call are added to those of the config.
     *
     * @defaultValue `[]`
     */
    readonly known?: readonly IKnownAccessibilityProblem[];
}
