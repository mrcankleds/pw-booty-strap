import type { Locator } from '@playwright/test';

/**
 * The longest to wait, in milliseconds, for CSS transitions to finish. Something that animates for longer, such as an autoplay progress bar, is
 * not waited out.
 */
const MAX_TRANSITION_MS = 2000;

/** How long carousels take to accept clicks again after their last transition ends. */
const TRANSITION_END_MS = 50;

/** The part of the Web Animations API that is used, as this project builds without the DOM library. */
interface IAnimatable {
    /** Lists the animations on the element and, with `subtree`, below it. */
    readonly getAnimations: (options: {
        subtree: boolean;
    }) => readonly { readonly finished: Promise<unknown> }[];
}

/**
 * Waits out the CSS transitions running in an element, for up to two seconds.
 *
 * @param root - The element, such as the root of a carousel or the whole document.
 *
 * @internal
 */
export async function waitForTransitions(root: Locator): Promise<void> {
    await root.evaluate(
        async (element: IAnimatable, { limit, after }) => {
            // Only transitions: keyframe animations, such as spinners, can run forever.
            const running = element
                .getAnimations({ subtree: true })
                .filter((animation) => 'transitionProperty' in animation);
            if (running.length === 0) {
                return;
            }
            await Promise.race([
                Promise.allSettled(running.map(async (animation) => animation.finished)),
                new Promise((resolve) => {
                    setTimeout(resolve, limit);
                }),
            ]);
            await new Promise((resolve) => {
                setTimeout(resolve, after);
            });
        },
        { limit: MAX_TRANSITION_MS, after: TRANSITION_END_MS },
    );
}
