// Chooses the fields that a generated test asks for.

import { getNamedType, isRequiredArgument, isUnionType, type GraphQLSchema } from 'graphql';
import { fieldsIn, isComposite, type TComposite } from '../emit-schema.ts';

/** A selection, as a value. */
export interface ISelection {
    readonly [name: string]: ISelection | true;
}

/** Asks an object only for the name of its type, where the answer itself does not matter. */
export const NAME_ONLY: ISelection = { __typename: true };

/** How many objects deep a selection goes to find something with an identifier. */
const DEEPEST = 3;

/**
 * Whether a type is a thing with an identifier, instead of something around it, such as a page of a list.
 *
 * @param type - The type.
 * @returns `true` when it has an `id`.
 */
function isRecordType(type: TComposite): boolean {
    return fieldsIn(type).some(({ name }) => name === 'id');
}

/**
 * Chooses fields of a type: those without fields of their own, and what a page or an answer holds.
 *
 * @param schema - The schema.
 * @param type - The type.
 * @param depth - How many objects deep it may go.
 * @returns The selection.
 *
 * @internal
 */
export function sampleSelection(
    schema: GraphQLSchema,
    type: TComposite,
    depth = DEEPEST,
): ISelection {
    if (isUnionType(type)) {
        const members = schema
            .getPossibleTypes(type)
            .map((member) => [member.name, sampleSelection(schema, member, 0)] as const);
        return { $on: Object.fromEntries(members) };
    }
    const usable = fieldsIn(type).filter(
        ({ args, deprecationReason }) =>
            (deprecationReason ?? undefined) === undefined && !args.some(isRequiredArgument),
    );
    const chosen = usable.flatMap(
        ({ name, type: given }): (readonly [string, ISelection | true])[] => {
            const named = getNamedType(given);
            if (!isComposite(named)) {
                return [[name, true]];
            }
            return isRecordType(type) || depth === 0
                ? []
                : [[name, sampleSelection(schema, named, depth - 1)]];
        },
    );
    return chosen.length === 0 ? NAME_ONLY : Object.fromEntries(chosen);
}
