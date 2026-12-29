import type { DeclarationReflection } from 'typedoc';
import type { IReferencePage } from './page-map.ts';

/**
 * Finds the member that an inherited member comes from.
 *
 * @param member - The member of a class or interface.
 * @returns The original, or `undefined` for a member the class declares itself.
 */
export const inheritanceOf = (
    member: DeclarationReflection,
): DeclarationReflection['inheritedFrom'] =>
    member.inheritedFrom ??
    member.signatures?.[0]?.inheritedFrom ??
    member.getSignature?.inheritedFrom;

/**
 * Follows an inherited member back to the class or interface that first declares it.
 *
 * @param member - The member of a class or interface.
 * @returns The first declaration, or `undefined` for a member the class declares itself.
 */
export const originOf = (member: DeclarationReflection): DeclarationReflection['inheritedFrom'] => {
    const source = inheritanceOf(member);
    const target = source?.reflection;
    const earlier = target?.isDeclaration() === true ? originOf(target) : undefined;
    return earlier?.reflection ? earlier : source;
};

/**
 * Whether a page names an inherited member. It does not when the member is protected, when the page
 * already describes the class that declares it, or when that class is not part of this package (such
 * as `Error`).
 *
 * @param member - The member of a class.
 * @param page - The page that shows the class.
 * @returns `true` when the page links to the member's entry on another page.
 */
export const isInheritedOn = (member: DeclarationReflection, page: IReferencePage): boolean => {
    const owner = originOf(member)?.reflection?.parent;
    return (
        owner !== undefined &&
        !member.flags.isProtected &&
        owner !== page.lead &&
        !page.classes.some(({ declaration }) => declaration === owner)
    );
};
