// Works out who a test runs as: one identity for API calls, and one for the browser.

import type { IIdentitiesOptions, IIdentityChoice } from '../types.ts';

/** Who a test runs as, once the defaults are applied. `undefined` means nobody. */
export interface IIdentitySides {
    /** The identity that API calls and the `auth` fixture act as. */
    readonly api: string | undefined;
    /** The identity that the browser starts signed in as. */
    readonly ui: string | undefined;
}

/**
 * Checks that an `identity` option has sides. Playwright runs tests without checking their types,
 * so a bare name would otherwise be ignored and the test would run as the defaults.
 *
 * @param choice - The value of the option.
 * @throws An `Error` that shows the right form when it is not an object.
 */
function assertChoice(choice: unknown): void {
    if (typeof choice !== 'object' || choice === null) {
        const name = typeof choice === 'string' ? choice : '<name>';
        throw new Error(
            'The `identity` option says who API calls run as and who is signed in to the browser. ' +
                `Use \`{ api: "${name}" }\`, \`{ ui: "${name}" }\` or both.`,
        );
    }
}

/**
 * Applies the defaults to a test's `identity` option. Each side has its own default and never
 * borrows from the other, so a test cannot call the API as the user it signed in by accident.
 *
 * @param choice - The value of the option.
 * @param options - The options of `defineIdentities`, which hold the defaults.
 * @returns Both sides.
 * @throws An `Error` when the option is a bare name.
 *
 * @internal
 */
export function identitySides(
    choice: IIdentityChoice,
    options: Pick<IIdentitiesOptions, 'defaultApiIdentity' | 'defaultUiIdentity'>,
): IIdentitySides {
    assertChoice(choice);
    return {
        api: choice.api ?? options.defaultApiIdentity,
        ui: choice.ui ?? options.defaultUiIdentity,
    };
}
