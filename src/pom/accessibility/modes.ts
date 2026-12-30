// Shows a page in the other colours that it may have, for as long as a check takes.

import type { Page } from '@playwright/test';
import { waitForTransitions } from '../transitions.ts';
import type { TAccessibilityMode } from './types.ts';

/** What Playwright can make a visitor's system ask for. */
type TMedia = Pick<NonNullable<Parameters<Page['emulateMedia']>[0]>, 'colorScheme' | 'contrast'>;

/** What the system asks for in each mode. */
const MEDIA = {
    dark: { colorScheme: 'dark' },
    'high-contrast': { contrast: 'more' },
} as const satisfies Readonly<Record<TAccessibilityMode, TMedia>>;

/** What is used of the browser itself. */
interface IBrowserGlobals {
    /** Asks what the visitor's system prefers. */
    readonly matchMedia: (query: string) => {
        /** Whether it does. */
        readonly matches: boolean;
    };
    /** Calls back before the next frame is drawn. */
    readonly requestAnimationFrame: (callback: () => void) => void;
}

/**
 * Finds what the visitor's system asks for now, to go back to it. Playwright itself can only go back to
 * what the computer says, and not to what the config of the tests says.
 *
 * @param page - The page.
 * @returns It.
 */
async function currentMedia(page: Page): Promise<TMedia> {
    return page.evaluate(() => {
        const { matchMedia } = globalThis as unknown as IBrowserGlobals;
        return {
            colorScheme: matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light',
            contrast: matchMedia('(prefers-contrast: more)').matches ? 'more' : 'no-preference',
        };
    });
}

/**
 * Changes what the visitor's system asks for, and waits until the page has its new colours.
 *
 * @param page - The page.
 * @param media - What to ask for.
 */
async function changeMedia(page: Page, media: TMedia): Promise<void> {
    await page.emulateMedia(media);
    // A script may change the colours, which it does in the next frame. They may also fade.
    await page.evaluate(async () => {
        const { requestAnimationFrame } = globalThis as unknown as IBrowserGlobals;
        for (let frame = 0; frame < 2; frame += 1) {
            await new Promise<void>((resolve) => {
                requestAnimationFrame(() => {
                    resolve();
                });
            });
        }
    });
    await waitForTransitions(page.locator('html'));
}

/**
 * Does something while the page has other colours.
 *
 * @typeParam TResult - What it gives.
 * @param page - The page.
 * @param mode - Which colours.
 * @param action - What to do.
 * @returns What the action gives. The page then has its earlier colours again.
 *
 * @internal
 */
export async function inMode<TResult>(
    page: Page,
    mode: TAccessibilityMode,
    action: () => Promise<TResult>,
): Promise<TResult> {
    const before = await currentMedia(page);
    try {
        await changeMedia(page, MEDIA[mode]);
        return await action();
    } finally {
        await changeMedia(page, before);
    }
}
