// How the generated `schema.ts` describes a GraphQL schema to the compiler.

/**
 * One field of a GraphQL type: what it gives, and its arguments when it has any.
 *
 * @public
 */
export interface IGraphqlField {
    /** What the field gives. A type with fields of its own is an {@link IGraphqlObject}. */
    readonly type: unknown;
    /** The arguments, by name. */
    readonly args?: object;
}

/**
 * A GraphQL type with fields: an object, an interface or a union.
 *
 * @public
 */
export interface IGraphqlObject {
    /** Its name, which `__typename` gives. For an interface or a union, the names of its members. */
    readonly name: string;
    /** Its fields, as an {@link IGraphqlField} each. */
    readonly fields: object;
}

/**
 * The entry points of a GraphQL schema.
 *
 * @public
 */
export interface IGraphqlSchema {
    /** The type whose fields are the queries. */
    readonly query: IGraphqlObject;
    /** The type whose fields are the mutations. */
    readonly mutation?: IGraphqlObject;
}

/**
 * What a field gives.
 *
 * @typeParam TField - The field.
 *
 * @public
 */
export type TGraphqlFieldType<TField> = TField extends {
    /** What the field gives. */
    readonly type: infer TType;
}
    ? TType
    : never;

/**
 * The arguments of a field, or `never` when it has none.
 *
 * @typeParam TField - The field.
 *
 * @public
 */
export type TGraphqlArgs<TField> = TField extends {
    /** The arguments, by name. */
    readonly args: infer TArgs;
}
    ? TArgs
    : never;

/**
 * A type without its lists and `null`.
 *
 * @typeParam TType - What a field gives.
 *
 * @public
 */
export type TGraphqlNamed<TType> = TType extends null
    ? never
    : TType extends readonly (infer TItem)[]
      ? TGraphqlNamed<TItem>
      : TType;
