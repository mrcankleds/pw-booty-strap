import type { Locator } from '@playwright/test';
import type { Element } from './Element.ts';
import type { TAriaRole, TElementClass, TElementResolver, TRoleDefinition } from './types.ts';
import { isAccessibleName, resolveRoleDefinition } from './resolve-definition.ts';

/**
 * Describes one typed element: which {@link Element} class wraps it and how it is found from its
 * owner's root.
 *
 * @remarks
 * Create descriptors with the short functions, such as `button('Save')`, or with `defineElement`
 * for a class of your own, rather than with this constructor. A plain locator or resolver becomes a
 * generic {@link Element}; a descriptor becomes an instance of its class, such as a `TextInput` or
 * `Checkbox`, with that class's actions and checks.
 *
 * @example
 * ```ts
 * import { createElementMap, textInput } from 'pw-booty-strap/pom';
 *
 * // `textInput` returns an `ElementDescriptor<TextInput>`.
 * const email = textInput('Email');
 * const { elements } = createElementMap<{ email: typeof email }>(page.getByRole('form'), { email });
 * await elements.email.fill('ada@example.com');
 * ```
 *
 * @typeParam TElement - The element class the descriptor creates.
 * @public
 */
export class ElementDescriptor<TElement extends Element> {
    /** The element class that wraps the resolved locator. */
    private readonly type: TElementClass<TElement>;
    /** Finds the element's locator from the owner's root. */
    private readonly resolve: TElementResolver;

    /**
     * Creates a descriptor.
     *
     * @param type - The element class that wraps the resolved locator.
     * @param definition - The accessible name (exact, or a regular expression), raw locator or root-scoped resolver.
     * @param role - The role that an accessible-name `definition` is resolved with; see
     * `resolveRoleDefinition`.
     * @throws If `definition` is an accessible name but no `role` is given.
     */
    public constructor(
        type: TElementClass<TElement>,
        definition: TRoleDefinition,
        role: TAriaRole | undefined,
    ) {
        this.type = type;
        if (!isAccessibleName(definition)) {
            this.resolve = typeof definition === 'function' ? definition : () => definition;
        } else if (role === undefined) {
            throw new Error(
                `${type.name} has no static ROLE, so "${String(definition)}" cannot be found by accessible name. Pass a locator or resolver instead.`,
            );
        } else {
            this.resolve = (root) => resolveRoleDefinition(root, role, definition);
        }
    }

    /**
     * Resolves the element from its owner's root and wraps it in the descriptor's class.
     *
     * @param root - The owner's root, which accessible names and resolvers are scoped to.
     * @returns The typed element.
     */
    public build(root: Locator): TElement {
        return new this.type(this.resolve(root));
    }
}
