// Which fields a GraphQL call may ask for, and what the answer to a selection looks like.

import type {
    IGraphqlObject,
    TGraphqlArgs,
    TGraphqlFieldType,
    TGraphqlNamed,
} from './schema-types.ts';

/**
 * The arguments of a field inside a selection, under `$`. They can be left out when all are optional.
 *
 * @typeParam TField - The field.
 *
 * @public
 */
export type TGraphqlFieldArgs<TField> = [TGraphqlArgs<TField>] extends [never]
    ? unknown
    : Partial<TGraphqlArgs<TField>> extends TGraphqlArgs<TField>
      ? {
            /** The arguments of the field. */
            readonly $?: TGraphqlArgs<TField>;
        }
      : {
            /** The arguments of the field. */
            readonly $: TGraphqlArgs<TField>;
        };

/**
 * How to ask for one field: `true`, or a selection when it has fields of its own. Arguments go under `$`.
 *
 * @typeParam TField - The field.
 *
 * @public
 */
export type TGraphqlFieldSelection<TField> = [TGraphqlNamed<TGraphqlFieldType<TField>>] extends [
    IGraphqlObject,
]
    ? TGraphqlSelection<TGraphqlNamed<TGraphqlFieldType<TField>>> & TGraphqlFieldArgs<TField>
    : [TGraphqlArgs<TField>] extends [never]
      ? true
      : Partial<TGraphqlArgs<TField>> extends TGraphqlArgs<TField>
        ? true | TGraphqlFieldArgs<TField>
        : TGraphqlFieldArgs<TField>;

/**
 * The fields to ask for. For an interface or a union, `$on` holds the fields of each member.
 *
 * @example
 * ```ts
 * { id: true, items: { name: true }, price: { $: { currency: 'EUR' } } }
 * { __typename: true, $on: { Book: { pages: true }, Film: { minutes: true } } }
 * ```
 *
 * @typeParam TType - The type that has the fields.
 *
 * @public
 */
export type TGraphqlSelection<TType> = TType extends IGraphqlObject
    ? {
          readonly [TName in keyof TType['fields']]?: TGraphqlFieldSelection<
              TType['fields'][TName]
          >;
      } & {
          /** The name of the type. */
          readonly __typename?: true;
      } & TGraphqlMemberSelection<TType>
    : never;

/**
 * The part of a selection for the members of an interface or a union.
 *
 * @typeParam TType - The type.
 *
 * @public
 */
export type TGraphqlMemberSelection<TType> = TType extends {
    /** The members, by name. */
    readonly possible: infer TPossible;
}
    ? {
          /** The fields to ask for when it is this member. The answer then has `__typename` too. */
          readonly $on?: {
              readonly [TName in keyof TPossible]?: TGraphqlSelection<TPossible[TName]>;
          };
      }
    : unknown;

/**
 * Finds names in a selection that the schema does not have, which TypeScript would let through.
 *
 * @typeParam TGiven - The selection as it was written.
 * @typeParam TAllowed - What the schema allows.
 *
 * @public
 */
export type TGraphqlKnown<TGiven, TAllowed> = {
    readonly [TName in keyof TGiven]: TName extends keyof TAllowed
        ? TGiven[TName] extends readonly unknown[]
            ? TGiven[TName]
            : TGiven[TName] extends object
              ? TGraphqlKnown<TGiven[TName], Exclude<TAllowed[TName], true | null | undefined>>
              : TGiven[TName]
        : `The schema has no "${TName & string}" here`;
};

/**
 * The answer to a selection on one type.
 *
 * @typeParam TType - The type.
 * @typeParam TChosen - The selection.
 *
 * @public
 */
export type TGraphqlFields<TType extends IGraphqlObject, TChosen> = {
    -readonly [TName in keyof TChosen as TName extends '$' | '$on'
        ? never
        : TName]: TName extends '__typename'
        ? TType['name']
        : TName extends keyof TType['fields']
          ? TGraphqlResult<TGraphqlFieldType<TType['fields'][TName]>, TChosen[TName]>
          : never;
};

/**
 * The answer to a selection on an object, an interface or a union. With `$on` it is one of the members,
 * which `__typename` tells apart.
 *
 * @typeParam TType - The type.
 * @typeParam TChosen - The selection.
 *
 * @public
 */
export type TGraphqlObjectResult<TType extends IGraphqlObject, TChosen> = TType extends {
    /** The members, by name. */
    readonly possible: infer TPossible;
}
    ? TChosen extends {
          /** The selection of each member. */
          readonly $on: infer TMembers;
      }
        ? {
              [TName in keyof TPossible]: TPossible[TName] extends IGraphqlObject
                  ? TGraphqlFields<
                        TPossible[TName],
                        Omit<TChosen, '$on' | '__typename'> &
                            (TName extends keyof TMembers ? TMembers[TName] : unknown) & {
                                /** Always asked for, to tell the members apart. */
                                readonly __typename: true;
                            }
                    >
                  : never;
          }[keyof TPossible]
        : TGraphqlFields<TType, TChosen>
    : TGraphqlFields<TType, TChosen>;

/**
 * The answer to a selection: only the fields that were asked for, with the lists and `null` of the schema.
 *
 * @typeParam TType - What the field gives.
 * @typeParam TChosen - The selection.
 *
 * @public
 */
export type TGraphqlResult<TType, TChosen> = TType extends null
    ? null
    : TType extends readonly (infer TItem)[]
      ? TGraphqlResult<TItem, TChosen>[]
      : TType extends IGraphqlObject
        ? TGraphqlObjectResult<TType, TChosen>
        : TType;
