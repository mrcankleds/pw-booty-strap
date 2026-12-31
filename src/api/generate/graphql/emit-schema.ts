// Renders `schema.ts` of a GraphQL API: its types for the compiler, and what the client has to know.

import {
    getNamedType,
    isAbstractType,
    isEnumType,
    isInputObjectType,
    isInterfaceType,
    isListType,
    isNonNullType,
    isObjectType,
    isRequiredArgument,
    isRequiredInputField,
    isScalarType,
    isUnionType,
    type GraphQLArgument,
    type GraphQLField,
    type GraphQLInputField,
    type GraphQLInputObjectType,
    type GraphQLInputType,
    type GraphQLInterfaceType,
    type GraphQLNamedType,
    type GraphQLObjectType,
    type GraphQLOutputType,
    type GraphQLSchema,
    type GraphQLType,
    type GraphQLUnionType,
} from 'graphql';
import { GENERATED_MARKER, keyOf, literal, quote } from '../../../generate/index.ts';
import type { IGraphqlFieldMeta } from '../../types/index.ts';
import { apiConstantOf, pascalCase, unionOf, upperSnake } from '../output/emit-text.ts';
import { scalarOf } from './scalars.ts';

/** A type that has fields, or members that have. */
export type TComposite = GraphQLInterfaceType | GraphQLObjectType | GraphQLUnionType;

/**
 * Whether a type has fields to choose from.
 *
 * @param type - The type.
 * @returns `true` for an object, an interface or a union.
 *
 * @internal
 */
export function isComposite(type: GraphQLType | undefined): type is TComposite {
    return isObjectType(type) || isInterfaceType(type) || isUnionType(type);
}

/**
 * Lists the fields of a type.
 *
 * @param type - The type.
 * @returns The fields. A union has none of its own.
 *
 * @internal
 */
export function fieldsIn(type: TComposite): readonly GraphQLField<unknown, unknown>[] {
    return isUnionType(type) ? [] : Object.values(type.getFields());
}

/**
 * Names the interfaces and the constant that `schema.ts` exports.
 *
 * @param slug - The API's slug.
 * @returns The names.
 */
function schemaNames(
    slug: string,
): Readonly<Record<'enums' | 'inputs' | 'meta' | 'schema' | 'types', string>> {
    const name = pascalCase(slug);
    return {
        types: `I${name}Types`,
        inputs: `I${name}Inputs`,
        enums: `I${name}Enums`,
        schema: `I${name}Schema`,
        meta: `${upperSnake(slug)}_SCHEMA`,
    };
}

/**
 * Writes a description as a doc comment.
 *
 * @param description - The description in the schema, if any.
 * @param indent - The spaces before it.
 * @returns The comment's line, or none.
 */
function comment(description: string | null | undefined, indent: string): readonly string[] {
    const text = (description ?? '')
        .replaceAll('*/', String.raw`*\/`)
        .replaceAll(/\s+/gu, ' ')
        .trim();
    return text === '' ? [] : [`${indent}/** ${text} */`];
}

/**
 * Writes an exported interface.
 *
 * @param name - Its name.
 * @param description - What it holds.
 * @param members - Its lines.
 * @returns The lines, or none without members, because linters refuse an empty interface.
 */
function interfaceOf(
    name: string,
    description: string,
    members: readonly string[],
): readonly string[] {
    return members.length === 0
        ? []
        : [`/** ${description} */`, `export interface ${name} {`, ...members, '}', ''];
}

/** Writes the types of one schema. */
class SchemaRenderer {
    /** The names of what the file exports. */
    readonly #names: ReturnType<typeof schemaNames>;
    /** The schema. */
    readonly #schema: GraphQLSchema;

    /**
     * Prepares the renderer.
     *
     * @param slug - The API's slug.
     * @param schema - The schema.
     */
    public constructor(slug: string, schema: GraphQLSchema) {
        this.#names = schemaNames(slug);
        this.#schema = schema;
    }

    /**
     * Writes what a field gives.
     *
     * @param type - The type in the schema.
     * @returns The TypeScript type.
     */
    public output(type: GraphQLOutputType): string {
        if (isNonNullType(type)) {
            return isListType(type.ofType)
                ? `(${this.output(type.ofType.ofType)})[]`
                : this.#named(type.ofType, 'output');
        }
        return isListType(type)
            ? `(${this.output(type.ofType)})[] | null`
            : `${this.#named(type, 'output')} | null`;
    }

    /**
     * Writes what an argument or a field of an input takes.
     *
     * @param type - The type in the schema.
     * @returns The TypeScript type.
     */
    public input(type: GraphQLInputType): string {
        if (isNonNullType(type)) {
            return isListType(type.ofType)
                ? `readonly (${this.input(type.ofType.ofType)})[]`
                : this.#named(type.ofType, 'input');
        }
        return isListType(type)
            ? `readonly (${this.input(type.ofType)})[] | null`
            : `${this.#named(type, 'input')} | null`;
    }

    /**
     * Writes a type with fields.
     *
     * @param type - The type.
     * @returns Its lines.
     */
    public composite(type: TComposite): readonly string[] {
        const members = isAbstractType(type)
            ? [...this.#schema.getPossibleTypes(type)].map(({ name }) => name)
            : [];
        return [
            ...comment(type.description, '    '),
            `    ${type.name}: {`,
            `        name: ${isAbstractType(type) ? unionOf(members) : quote(type.name)};`,
            ...(isUnionType(type)
                ? ['        fields: object;']
                : [
                      '        fields: {',
                      ...fieldsIn(type).flatMap((field) => [
                          ...comment(field.description, '            '),
                          `            ${keyOf(field.name)}: { type: ${this.output(field.type)}${this.#args(field.args)} };`,
                      ]),
                      '        };',
                  ]),
            ...(isAbstractType(type)
                ? [
                      `        possible: { ${members.map((name) => `${name}: ${this.#names.types}[${quote(name)}]`).join('; ')} };`,
                  ]
                : []),
            '    };',
        ];
    }

    /**
     * Writes an input type.
     *
     * @param type - The type.
     * @returns Its lines. One that takes exactly one of its fields is a union.
     */
    public inputObject(type: GraphQLInputObjectType): readonly string[] {
        const fields = Object.values(type.getFields());
        const body = type.isOneOf
            ? fields
                  .map(({ name }) => {
                      const members = fields.map((field) =>
                          field.name === name
                              ? `${keyOf(name)}: ${this.input(field.type).replace(/ \| null$/u, '')}`
                              : `${keyOf(field.name)}?: never`,
                      );
                      return `{ ${members.join('; ')} }`;
                  })
                  .join(' | ')
            : `{ ${fields.map((field) => this.#member(field, isRequiredInputField(field))).join('; ')} }`;
        return [...comment(type.description, '    '), `    ${type.name}: ${body};`];
    }

    /**
     * Writes the arguments of a field.
     *
     * @param args - The arguments.
     * @returns The member of the field, or nothing.
     */
    #args(args: readonly GraphQLArgument[]): string {
        const members = args.map((arg) => this.#member(arg, isRequiredArgument(arg)));
        return members.length === 0 ? '' : `; args: { ${members.join('; ')} }`;
    }

    /**
     * Writes one argument, or one field of an input.
     *
     * @param member - The member.
     * @param isRequired - Whether it has to be given.
     * @returns The TypeScript member.
     */
    #member(member: GraphQLArgument | GraphQLInputField, isRequired: boolean): string {
        const { name, type } = member;
        return isRequired
            ? `${keyOf(name)}: ${this.input(type)}`
            : `${keyOf(name)}?: ${this.input(type)} | undefined`;
    }

    /**
     * Writes a type without lists.
     *
     * @param type - The type.
     * @param side - Whether it is in an answer or an argument, which matters for scalars.
     * @returns The TypeScript type.
     */
    #named(type: GraphQLInputType | GraphQLOutputType, side: 'input' | 'output'): string {
        const { types, inputs, enums } = this.#names;
        const named: GraphQLNamedType = getNamedType(type);
        if (isScalarType(named)) {
            return scalarOf(named)?.[side] ?? 'unknown';
        }
        const group = isEnumType(named) ? enums : isInputObjectType(named) ? inputs : types;
        return `${group}[${quote(named.name)}]`;
    }
}

/**
 * Describes the fields of a type for the client.
 *
 * @param type - The type.
 * @param keepsAll - Whether to list also those that the client can write without knowing anything.
 * @returns The fields, by name.
 */
function metaOf(type: TComposite, keepsAll: boolean): Readonly<Record<string, IGraphqlFieldMeta>> {
    return Object.fromEntries(
        fieldsIn(type).flatMap(({ name, type: given, args }) => {
            const named = getNamedType(given);
            const meta: IGraphqlFieldMeta = {
                ...(isComposite(named) ? { type: named.name } : {}),
                ...(args.length === 0
                    ? {}
                    : {
                          args: Object.fromEntries(args.map((arg) => [arg.name, String(arg.type)])),
                      }),
            };
            return keepsAll || Object.keys(meta).length > 0 ? [[name, meta]] : [];
        }),
    );
}

/**
 * Renders `<output>/<slug>/schema.ts`.
 *
 * @param slug - The API's slug.
 * @param schema - The schema.
 * @returns The file content.
 * @throws An `Error` when the schema has no queries, which GraphQL requires.
 *
 * @internal
 */
export function renderSchema(slug: string, schema: GraphQLSchema): string {
    const query = schema.getQueryType();
    const mutation = schema.getMutationType();
    if (!query) {
        throw new Error(
            `The GraphQL schema of "${slug}" has no queries. Check that it is all there.`,
        );
    }
    const names = schemaNames(slug);
    const renderer = new SchemaRenderer(slug, schema);
    const types = Object.values(schema.getTypeMap()).filter(({ name }) => !name.startsWith('__'));
    const composites = types.filter(isComposite);
    const roots = new Set<string>([query.name, ...(mutation ? [mutation.name] : [])]);
    const meta = composites
        .map((type) => [type.name, metaOf(type, roots.has(type.name))] as const)
        .filter(([name, fields]) => roots.has(name) || Object.keys(fields).length > 0);
    return [
        GENERATED_MARKER,
        '// Regenerate with `pw-booty-strap generate-api`.',
        "import type { IGraphqlMeta } from 'pw-booty-strap/api';",
        '',
        ...interfaceOf(
            names.enums,
            `The values of each enum of the ${slug} API.`,
            types
                .filter(isEnumType)
                .flatMap((type) => [
                    ...comment(type.description, '    '),
                    `    ${type.name}: ${unionOf(type.getValues().map(({ name }) => name))};`,
                ]),
        ),
        ...interfaceOf(
            names.inputs,
            `The inputs that arguments of the ${slug} API take.`,
            types.filter(isInputObjectType).flatMap((type) => renderer.inputObject(type)),
        ),
        ...interfaceOf(
            names.types,
            `The types of the ${slug} API that have fields.`,
            composites.flatMap((type) => renderer.composite(type)),
        ),
        `/** Where the ${slug} API starts. */`,
        `export interface ${names.schema} {`,
        `    query: ${names.types}[${quote(query.name)}];`,
        ...(mutation ? [`    mutation: ${names.types}[${quote(mutation.name)}];`] : []),
        '}',
        '',
        '/** What the client has to know to write a query. */',
        `export const ${names.meta}: IGraphqlMeta<${names.schema}> = {`,
        `    query: ${quote(query.name)},`,
        ...(mutation ? [`    mutation: ${quote(mutation.name)},`] : []),
        '    fields: {',
        ...meta.map(([name, fields]) => `        ${name}: ${literal(fields)},`),
        '    },',
        '};',
        '',
    ].join('\n');
}

/** What the definition of a GraphQL API is rendered from. */
interface IGraphqlWrapperInput {
    /** The API's slug. */
    readonly slug: string;
    /** The address of the API. */
    readonly baseUrl: string;
    /** Whether an error's message shows what the API says. */
    readonly includeErrorBody: boolean;
}

/**
 * Renders `<output>/<slug>/index.ts` of a GraphQL API.
 *
 * @param input - What to render from.
 * @returns The file content.
 *
 * @internal
 */
export function renderGraphqlWrapper(input: IGraphqlWrapperInput): string {
    const { slug, baseUrl, includeErrorBody } = input;
    const names = schemaNames(slug);
    const constant = apiConstantOf(slug);
    return [
        GENERATED_MARKER,
        '// Regenerate with `pw-booty-strap generate-api`.',
        "import type { IGraphqlDefinition } from 'pw-booty-strap/api';",
        "import { AUTH } from './auth.js';",
        `import { ${names.meta}, type ${names.schema} } from './schema.js';`,
        '',
        `/** The ${slug} API: pass it to a page as \`{ api: ${constant} }\`, or use the slug \`'${slug}'\`. */`,
        `export const ${constant}: IGraphqlDefinition<${quote(slug)}, ${names.schema}> = {`,
        `    slug: ${quote(slug)},`,
        `    baseUrl: ${quote(baseUrl)},`,
        '    sdk: {},',
        '    operations: {},',
        `    graphql: ${names.meta},`,
        ...(includeErrorBody ? ['    includeErrorBody: true,'] : []),
        '    auth: AUTH,',
        "    securitySchemes: { token: { type: 'http', scheme: 'bearer' } },",
        '};',
        '',
    ].join('\n');
}
