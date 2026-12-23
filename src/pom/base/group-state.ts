import { expect } from '@playwright/test';
import type { ElementHandle, Locator } from '@playwright/test';
import type { TAssertionOptions } from '../locator-options.ts';
import { assertConfigured } from './util.ts';

/**
 * The kind of state {@link expectExactly} reads from each group member.
 *
 * @internal
 */
type TGroupState = 'checked' | 'selected';

/**
 * The structural subset of a DOM element read in the page. The project compiles without the DOM
 * library, so this stands in for `HTMLElement`; every optional member is guarded at use.
 */
interface IPageElement {
    /** Whether the element is attached to the document. */
    readonly isConnected: boolean;
    /** The upper-case tag name. */
    readonly tagName?: string;
    /** The input type, for native inputs. */
    readonly type?: string;
    /** The native checked state, for inputs. */
    readonly checked?: boolean;
    /** The native selected state, for options. */
    readonly selected?: boolean;
    /** Reads an attribute value. */
    readonly getAttribute?: (name: string) => string | null;
}

/**
 * Reads every member's state in a single in-page task, so the values form one consistent snapshot.
 *
 * @param handles - One element handle per member, in declaration order.
 * @param state - Which state to read.
 * @returns One flag per member, or `undefined` if a member is detached.
 */
async function readStates(
    handles: readonly ElementHandle[],
    state: TGroupState,
): Promise<boolean[] | undefined> {
    const [first] = handles;
    if (first === undefined) {
        return [];
    }
    return await first.evaluate(
        (_element, [elements, mode]: readonly [readonly IPageElement[], TGroupState]) => {
            if (elements.some((element) => !element.isConnected)) {
                return undefined;
            }
            return elements.map((element) => {
                const aria = (name: string): boolean => element.getAttribute?.(name) === 'true';
                if (mode === 'selected') {
                    return element.tagName === 'OPTION'
                        ? element.selected === true
                        : aria('aria-selected');
                }
                const native =
                    element.tagName === 'INPUT' &&
                    (element.type === 'checkbox' || element.type === 'radio');
                return native ? element.checked === true : aria('aria-checked');
            });
        },
        [handles, state] as const,
    );
}

/**
 * Takes one atomic snapshot of the named members and returns the names whose state is on.
 *
 * @param members - The `[name, locator]` pairs, in declaration order.
 * @param state - Which state to read.
 * @param allowMissing - Whether a member that is not on the page counts as off.
 * @returns The names that are on, or `undefined` if any member matches several elements, is
 * detached while it is read, or is missing without `allowMissing`.
 */
async function snapshotNames<TName extends string>(
    members: readonly (readonly [TName, Locator])[],
    state: TGroupState,
    allowMissing: boolean,
): Promise<TName[] | undefined> {
    const handles: ElementHandle[] = [];
    const present: TName[] = [];
    try {
        for (const [name, locator] of members) {
            const matches = await locator.elementHandles();
            handles.push(...matches);
            if (matches.length === 1) {
                present.push(name);
            } else if (matches.length > 1 || !allowMissing) {
                return undefined;
            }
        }
        const flags = await readStates(handles, state);
        if (flags === undefined) {
            return undefined;
        }
        return present.filter((_name, index) => flags[index] === true);
    } finally {
        await Promise.all(handles.map(async (handle) => handle.dispose()));
    }
}

/**
 * Asserts that exactly the expected members are on, observing the whole group together.
 *
 * @remarks
 * Each retry reads every member in one in-page task, so a transition cannot satisfy the assertion
 * with a state the group never held at a single moment. A member that does not resolve to exactly
 * one element counts as a mismatch and is retried, unless `allowMissing` lets one that is not on
 * the page count as off. Components should use {@link expectSelection},
 * which also requires the group to exist.
 *
 * @param members - The `[name, locator]` pairs, in declaration order.
 * @param expected - The names expected to be on.
 * @param state - Which state to read: `checked` or `selected`.
 * @param message - An optional assertion message.
 * @param options - How long to retry.
 * @param allowMissing - Whether a member that is not on the page counts as off.
 * @throws An assertion error if the group does not match at the timeout.
 * @internal
 */
async function expectExactly<TName extends string>(
    members: readonly (readonly [TName, Locator])[],
    expected: readonly TName[],
    state: TGroupState,
    message?: string,
    options?: TAssertionOptions,
    allowMissing = false,
): Promise<void> {
    const ordered = members.map(([name]) => name).filter((name) => expected.includes(name));
    await expect
        .poll(async () => await snapshotNames(members, state, allowMissing), {
            ...options,
            ...(message === undefined ? {} : { message }),
        })
        .toEqual(ordered);
}

/**
 * The group of named items that {@link expectSelection} checks.
 *
 * @typeParam TName - The configured item names.
 * @internal
 */
export interface ISelectionGroup<TName extends string> {
    /** The component name used in the message when the root is missing, such as `"Listbox"`. */
    readonly component: string;
    /** The component's root, which must exist for the assertion to pass. */
    readonly root: Locator;
    /** The plural noun for the items used in the message, such as `"options"`. */
    readonly noun: string;
    /** Which state means "selected": `checked` or `selected`. */
    readonly state: TGroupState;
    /** Every configured name, in declaration order. */
    readonly names: readonly TName[];
    /** Finds one item's locator. */
    readonly locate: (name: TName) => Locator;
    /**
     * Whether an item that is not on the page counts as not selected, for a component that renders
     * its items as they are revealed, such as a tree. An item expected to be selected must still
     * be there.
     *
     * @defaultValue `false`: every configured item must be on the page.
     */
    readonly allowMissing?: boolean;
}

/**
 * Asserts that exactly the expected items of a component are selected, and no other configured item
 * is, retrying until it holds or the timeout passes.
 *
 * @remarks
 * The component's root must exist first, so expecting an empty selection cannot pass on a page
 * without the component. The whole group is then read together on each retry.
 *
 * @example
 * ```ts
 * await expectSelection(
 *     {
 *         component: 'Listbox',
 *         root: this.root,
 *         noun: 'options',
 *         state: 'selected',
 *         names: this.names,
 *         locate: (name) => this.options[name].locator,
 *     },
 *     names,
 *     options,
 * );
 * ```
 *
 * @typeParam TName - The configured item names.
 * @param group - The component's items and how to find them.
 * @param expected - The one name, or every name, expected to be selected. Order does not matter.
 * @param options - How long to retry each check.
 * @throws An `Error` at once if a name is not configured, or an assertion error if the component is
 * missing or the selection differs at the timeout.
 * @internal
 */
export async function expectSelection<TName extends string>(
    group: ISelectionGroup<TName>,
    expected: TName | readonly TName[],
    options?: TAssertionOptions,
): Promise<void> {
    const wanted = typeof expected === 'string' ? [expected] : expected;
    // Types catch this for a typed configuration, but not in JavaScript or for a widened name.
    const configured = Object.fromEntries(group.names.map((name) => [name, true]));
    assertConfigured(group.component, configured, wanted);
    await expect(group.root, `${group.component} is not on the page`).toBeAttached(options);
    await expectExactly(
        group.names.map((name) => [name, group.locate(name)] as const),
        wanted,
        group.state,
        `Expected only the given ${group.noun} to be ${group.state}`,
        options,
        group.allowMissing,
    );
}
