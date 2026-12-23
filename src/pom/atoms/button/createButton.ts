import type { Locator } from '@playwright/test';
import { Button } from './Button.ts';
import { createRoleElement } from '../util.ts';
import type { TButtonDefinition } from '../types.ts';

/**
 * Creates one semantic button from an accessible name, raw locator, or root-scoped resolver.
 *
 * @param root - The component root supplied to resolver functions and accessible-name lookups.
 * @param definition - The button definition to resolve.
 * @returns The semantic button wrapper.
 */
export function createButton(root: Locator, definition: TButtonDefinition): Button {
    return createRoleElement(root, 'button', definition, (locator) => new Button(locator));
}
