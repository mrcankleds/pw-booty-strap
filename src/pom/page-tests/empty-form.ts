// Finds out whether a form that is sent empty says which fields are missing, also to a screen reader.

import type { Locator } from '@playwright/test';

/** What a visitor fills in. A part may be one of these, or a component around it. */
const CONTROLS = [
    'input, select, textarea',
    ...'checkbox combobox listbox radiogroup spinbutton textbox'
        .split(' ')
        .map((role) => `[role="${role}"]`),
].join(', ');

/** Where an element keeps the last event with which the browser called it invalid. */
const REFUSED = 'pw-booty-strap.refused';

/** An event of the browser. */
interface IBrowserEvent {
    /** Whether the page keeps the browser from showing its own message. */
    readonly defaultPrevented: boolean;
}

/** What is used of an element in the browser. */
interface IBrowserElement {
    /** What it says, as a visitor sees it. */
    readonly innerText?: string;
    /** What is filled in. */
    readonly value?: string;
    /** Its labels. */
    readonly labels?: Iterable<IBrowserElement> | null;
    /** The form that it belongs to. */
    readonly form?: {
        /** Whether the browser leaves the checks to the page. */
        readonly noValidate: boolean;
    } | null;
    /** Reads an attribute. */
    readonly getAttribute: (name: string) => string | null;
    /** Whether a selector matches it. */
    readonly matches: (selector: string) => boolean;
    /** Finds the nearest element that matches, from this one outwards. */
    readonly closest: (selector: string) => IBrowserElement | null;
    /** Where it is on the screen. None when it is not shown. */
    readonly getClientRects: () => { readonly length: number };
    /** Finds the document that it is in, or the hidden part of a custom element. */
    readonly getRootNode: () => {
        /** Finds an element by its `id`. */
        readonly getElementById: (id: string) => IBrowserElement | null;
    };
    /** Listens to an event. */
    readonly addEventListener: (name: string, listener: (event: IBrowserEvent) => void) => void;
}

/** What a field tells its visitor. */
interface IFieldState {
    /** Whether it is on the page. */
    readonly isThere: boolean;
    /** Whether the browser refused it with a message of its own. */
    readonly isRefused: boolean;
    /** The visible texts that a screen reader reads with it. */
    readonly texts: readonly string[];
}

/**
 * Finds a part and the controls inside it.
 *
 * @param part - The part.
 * @returns Their locator.
 */
function controlsOf(part: Locator): Locator {
    return part.or(part.locator(CONTROLS));
}

/**
 * Notes each time that the browser refuses a field.
 *
 * @param part - The field.
 */
async function watchRefusals(part: Locator): Promise<void> {
    await controlsOf(part).evaluateAll((nodes: readonly object[], key) => {
        for (const node of nodes) {
            (node as IBrowserElement).addEventListener('invalid', (event) => {
                Reflect.set(node, key, event);
            });
        }
    }, REFUSED);
}

/**
 * Reads what a field tells its visitor now. It does not wait.
 *
 * @param part - The field.
 * @returns What it tells.
 */
async function readField(part: Locator): Promise<IFieldState> {
    return controlsOf(part).evaluateAll((nodes: readonly object[], key): IFieldState => {
        const elements = nodes as readonly IBrowserElement[];
        const isRefused = (element: IBrowserElement): boolean => {
            const event = Reflect.get(element, key) as IBrowserEvent | undefined;
            return event?.defaultPrevented === false && element.form?.noValidate !== true;
        };
        const linkedTo = (element: IBrowserElement, attribute: string): IBrowserElement[] =>
            (element.getAttribute(attribute) ?? '')
                .split(/\s+/u)
                .filter((id) => id !== '')
                .flatMap((id) => element.getRootNode().getElementById(id) ?? []);
        // Screen readers leave out an error message while its field is not marked as invalid.
        const isInvalid = (element: IBrowserElement): boolean =>
            !['', 'false'].includes(element.getAttribute('aria-invalid') ?? '');
        const textsOf = (element: IBrowserElement): readonly string[] =>
            [
                ...(element.labels ?? []),
                ...linkedTo(element, 'aria-describedby'),
                ...(isInvalid(element) ? linkedTo(element, 'aria-errormessage') : []),
            ]
                .filter((each) => each.getClientRects().length > 0)
                .map((each) => (each.innerText ?? '').trim())
                .filter((text) => text !== '');
        // One message is enough for a group of radio buttons or checkboxes.
        const groups = elements
            .filter((element) => element.matches('[type="radio"], [type="checkbox"]'))
            .flatMap(
                (element) => element.closest('fieldset, [role="group"], [role="radiogroup"]') ?? [],
            );
        return {
            isThere: elements.length > 0,
            isRefused: elements.some(isRefused),
            texts: [...elements, ...groups].flatMap(textsOf),
        };
    }, REFUSED);
}

/**
 * Empties a field that has a text already. Choices, such as a checkbox, stay as they are.
 *
 * @param part - The field.
 */
async function emptyField(part: Locator): Promise<void> {
    for (const control of await controlsOf(part).all()) {
        const hasText = await control.evaluate((node: object) => {
            const element = node as IBrowserElement;
            return (
                element.matches(':read-write') &&
                (element.value ?? '') !== '' &&
                element.getClientRects().length > 0
            );
        });
        if (hasText) {
            await control.fill('');
        }
    }
}

/**
 * Empties the fields of a form.
 *
 * @param fields - The fields that a visitor must fill in, by name.
 * @returns Finds the fields that do not say that they are missing. Call it after the form is sent, until
 *   it finds none.
 *
 * @internal
 */
export async function emptyForm(
    fields: ReadonlyMap<string, Locator>,
): Promise<() => Promise<readonly string[]>> {
    // Read first, because a page may show its messages as soon as a field is emptied.
    const before = new Map<string, readonly string[]>();
    for (const [name, field] of fields) {
        await watchRefusals(field);
        before.set(name, (await readField(field)).texts);
    }
    for (const field of fields.values()) {
        await emptyField(field);
    }
    return async () => {
        const problems: string[] = [];
        for (const [name, field] of fields) {
            // It cannot be read while the browser goes to another page.
            const state = await readField(field).catch(() => undefined);
            if (state?.isThere !== true) {
                problems.push(`${name} is no longer on the page`);
            } else if (
                !state.isRefused &&
                state.texts.every((text) => before.get(name)?.includes(text) === true)
            ) {
                problems.push(`${name} has no message of its own`);
            }
        }
        return problems;
    };
}
