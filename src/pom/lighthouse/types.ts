// The options of Lighthouse checks.

/**
 * What to do with one Lighthouse score: `true` checks it against its default, `false` leaves it out, and
 * a whole number from 0 to 100 is the lowest score that passes. With `0`, the score is only reported.
 *
 * @public
 */
export type TLighthouseCheck = boolean | number;

/**
 * How a Lighthouse check looks at a page: on a computer, or on a phone with a slower connection and
 * processor.
 *
 * @public
 */
export type TLighthouseDevice = 'desktop' | 'mobile';

/**
 * The scores that Lighthouse gives a page, each from 0 to 100, and what to do with them.
 *
 * @public
 */
export interface ILighthouseScores {
    /**
     * How fast the page loads. It depends on the computer and on what else runs, so leave some room.
     *
     * @defaultValue `true`, which needs 50.
     */
    readonly performance?: TLighthouseCheck;
    /**
     * Whether people with a disability can use the page. The `accessibility` fixture checks more rules
     * and names each element that breaks one, so this only adds the score.
     *
     * @defaultValue `true`, which only reports the score.
     */
    readonly accessibility?: TLighthouseCheck;
    /**
     * Whether the page follows good practice, such as HTTPS and no errors in the console.
     *
     * @defaultValue `true`, which needs 80.
     */
    readonly bestPractices?: TLighthouseCheck;
    /**
     * Whether search engines can find and read the page. Turn it off for pages that they never see, such
     * as those behind a sign-in.
     *
     * @defaultValue `true`, which needs 80.
     */
    readonly seo?: TLighthouseCheck;
    /**
     * Whether AI agents can read and use the page. Lighthouse still changes what it looks at.
     *
     * @defaultValue `true`, which only reports the score.
     */
    readonly agenticBrowsing?: TLighthouseCheck;
}

/**
 * The settings of Lighthouse checks: `lighthouseOptions` under `use` in `playwright.config.ts`, in
 * `test.use()`, or for one call of `lighthouse.check()`. Every check is on unless you turn it off.
 *
 * @example
 * ```ts
 * // playwright.config.ts
 * use: { lighthouseOptions: { performance: 70, seo: false, mobile: { performance: 40 } } },
 * ```
 *
 * @public
 */
export interface ILighthouseOptions extends ILighthouseScores {
    /**
     * Whether to check pages on a computer, or the scores that only count there. With `false`, those
     * checks are skipped.
     *
     * @defaultValue `true`
     */
    readonly desktop?: boolean | ILighthouseScores;
    /**
     * Whether to check pages on a phone, or the scores that only count there. With `false`, those checks
     * are skipped.
     *
     * @defaultValue `true`
     */
    readonly mobile?: boolean | ILighthouseScores;
    /**
     * Whether to attach Lighthouse's own report as `lighthouse.html`. It shows the page and every
     * address that it loads, so do not share it when those are private.
     *
     * @defaultValue `false`
     */
    readonly fullReport?: boolean;
}
