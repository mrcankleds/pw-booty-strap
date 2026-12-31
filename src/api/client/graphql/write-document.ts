// Writes the text of a GraphQL query from a selection, and puts the answer back in the same shape.

import { isRecord, listOf } from '../../../lib/values/index.ts';
import type { IGraphqlFieldMeta, IGraphqlMeta, IGraphqlSchema } from '../../types/index.ts';

/** One call of a query or a mutation. */
export interface IDocumentInput {
    /** Whether it is a query or a mutation. */
    readonly kind: keyof IGraphqlSchema;
    /** Its name. */
    readonly field: string;
    /** Its arguments, by name. */
    readonly args: unknown;
    /** The fields to ask for, when it gives any. */
    readonly selection: unknown;
}

/** A GraphQL document with its variables, ready to be sent. */
export interface IDocument {
    /** The text. */
    readonly query: string;
    /** The values of the variables in it. */
    readonly variables: Readonly<Record<string, unknown>>;
}

/**
 * Reads an own property by a name that a schema or an answer controls.
 *
 * @typeParam TValue - The type of the values.
 * @param values - The object, if there is one.
 * @param name - The name.
 * @returns The value, or `undefined`.
 */
function own<TValue>(
    values: Readonly<Record<string, TValue>> | undefined,
    name: string,
): TValue | undefined {
    return values !== undefined && Object.hasOwn(values, name) ? values[name] : undefined;
}

/**
 * Splits a selection into the fields to ask for, those of each member and the arguments.
 *
 * @param selection - The selection.
 * @returns Its parts.
 */
function partsOf(selection: Readonly<Record<string, unknown>>): {
    readonly fields: Readonly<Record<string, unknown>>;
    readonly members: Readonly<Record<string, Readonly<Record<string, unknown>>>>;
} {
    const { $on: members, ...others } = selection;
    return {
        // `$` holds the arguments of the field itself.
        fields: Object.fromEntries(Object.entries(others).filter(([name]) => name !== '$')),
        members: Object.fromEntries(
            Object.entries(isRecord(members) ? members : {}).filter(
                (entry): entry is [string, Record<string, unknown>] => isRecord(entry[1]),
            ),
        ),
    };
}

/**
 * Names a field of a member in the answer. GraphQL refuses a query in which two members have a field of
 * the same name with different types, so a name that is used twice gets the member's name added.
 *
 * @param name - The field.
 * @param member - The member.
 * @param selection - The selection that both are in.
 * @returns The name to ask for it by.
 */
function aliasOf(name: string, member: string, selection: ReturnType<typeof partsOf>): string {
    const others = Object.entries(selection.members).filter(([other]) => other !== member);
    const isShared =
        name !== '__typename' &&
        [selection.fields, ...others.map(([, fields]) => fields)].some((fields) =>
            Object.hasOwn(fields, name),
        );
    return isShared ? `${name}__${member}` : name;
}

/** Writes one document, and collects its variables on the way. */
class DocumentWriter {
    /** The variables, by name. */
    readonly #variables = new Map<string, { readonly type: string; readonly value: unknown }>();
    /** What the schema says about its fields. */
    readonly #meta: IGraphqlMeta;

    /**
     * Starts a document.
     *
     * @param meta - The schema.
     */
    public constructor(meta: IGraphqlMeta) {
        this.#meta = meta;
    }

    /**
     * Writes the document.
     *
     * @param input - The call.
     * @param type - The name of the type that has the query or mutation.
     * @returns The document.
     */
    public write(input: IDocumentInput, type: string): IDocument {
        const { kind, field, args, selection } = input;
        const content = isRecord(selection)
            ? { ...selection, $: args }
            : (selection ?? { $: args });
        const body = this.#field(type, field, content, field);
        const declared = [...this.#variables].map(
            ([name, variable]) => `$${name}: ${variable.type}`,
        );
        const variables = declared.length === 0 ? '' : `(${declared.join(', ')})`;
        return {
            query: `${kind} ${field}${variables} { ${body} }`,
            variables: Object.fromEntries(
                [...this.#variables].map(([name, { value }]) => [name, value]),
            ),
        };
    }

    /**
     * Writes one field with its arguments and its own fields.
     *
     * @param type - The name of the type that has it.
     * @param name - The field.
     * @param chosen - What to ask for: `true`, or a selection.
     * @param path - Where it is, to name its variables after.
     * @returns The text.
     */
    #field(type: string, name: string, chosen: unknown, path: string): string {
        const meta = own(own(this.#meta.fields, type), name);
        const selection = isRecord(chosen) ? chosen : {};
        const text = `${name}${this.#args(name, meta, selection['$'], path)}`;
        return meta?.type === undefined
            ? text
            : `${text} { ${this.#selection(meta.type, name, selection, path)} }`;
    }

    /**
     * Writes the arguments of a field, each as a variable.
     *
     * @param field - The field.
     * @param meta - What the schema says about it.
     * @param args - The arguments. One that is `undefined` is left out.
     * @param path - Where the field is.
     * @returns The text, or nothing without arguments.
     * @throws An `Error` when the schema has no such argument.
     */
    #args(field: string, meta: IGraphqlFieldMeta | undefined, args: unknown, path: string): string {
        const given = Object.entries(isRecord(args) ? args : {}).filter(
            ([, value]) => value !== undefined,
        );
        const written = given.map(([name, value]) => {
            const type = own(meta?.args, name);
            if (type === undefined) {
                const known = Object.keys(meta?.args ?? {}).join(', ');
                throw new Error(
                    `"${field}" has no argument "${name}". ${known === '' ? 'It has none.' : `It has: ${known}.`}`,
                );
            }
            return `${name}: $${this.#variable(`${path}_${name}`, type, value)}`;
        });
        return written.length === 0 ? '' : `(${written.join(', ')})`;
    }

    /**
     * Adds a variable.
     *
     * @param wanted - The name it should have.
     * @param type - Its type, as the schema writes it.
     * @param value - Its value.
     * @returns The name it got.
     */
    #variable(wanted: string, type: string, value: unknown): string {
        let name = wanted;
        for (let count = 2; this.#variables.has(name); count += 1) {
            name = `${wanted}_${String(count)}`;
        }
        this.#variables.set(name, { type, value });
        return name;
    }

    /**
     * Writes the fields to ask for.
     *
     * @param type - The name of the type that has them.
     * @param field - The field that gives the type, for the message.
     * @param selection - The selection.
     * @param path - Where it is.
     * @returns The text between the braces.
     * @throws An `Error` when it asks for nothing.
     */
    #selection(
        type: string,
        field: string,
        selection: Readonly<Record<string, unknown>>,
        path: string,
    ): string {
        const parts = partsOf(selection);
        const members = Object.entries(parts.members);
        const names = Object.keys(parts.fields).filter(
            (name) => parts.fields[name] !== undefined && name !== '__typename',
        );
        const hasName = parts.fields['__typename'] !== undefined || members.length > 0;
        if (names.length === 0 && !hasName) {
            throw new Error(
                `"${field}" has fields of its own, so say which you want, such as { __typename: true }.`,
            );
        }
        return listOf(
            hasName && '__typename',
            ...names.map((name) => this.#field(type, name, parts.fields[name], `${path}_${name}`)),
            ...members.map(([member, fields]) => {
                const written = Object.keys(fields)
                    .filter((name) => name !== '$' && fields[name] !== undefined)
                    .map((name) => {
                        const alias = aliasOf(name, member, parts);
                        const text = this.#field(member, name, fields[name], `${path}_${alias}`);
                        return alias === name ? text : `${alias}: ${text}`;
                    });
                return `... on ${member} { ${['__typename', ...written].join(' ')} }`;
            }),
        ).join(' ');
    }
}

/**
 * Writes the document of one call.
 *
 * @param meta - The schema.
 * @param input - The call.
 * @returns The text and the variables.
 * @throws An `Error` when an argument is not in the schema, or an object is asked for without fields.
 *
 * @internal
 */
export function writeDocument(meta: IGraphqlMeta, input: IDocumentInput): IDocument {
    return new DocumentWriter(meta).write(input, meta[input.kind] ?? '');
}

/**
 * Gives an answer the shape of its selection: the fields of each member under their own names.
 *
 * @param data - What the API sent for the selection.
 * @param selection - The selection.
 * @returns The answer.
 *
 * @internal
 */
export function shapeAnswer(data: unknown, selection: unknown): unknown {
    if (Array.isArray(data)) {
        return data.map((item) => shapeAnswer(item, selection));
    }
    if (!isRecord(data) || !isRecord(selection)) {
        return data;
    }
    const parts = partsOf(selection);
    const member = String(data['__typename']);
    const named = [
        ...('__typename' in data ? [['__typename', '__typename', true] as const] : []),
        ...Object.entries(parts.fields).map(([name, chosen]) => [name, name, chosen] as const),
        ...Object.entries(own(parts.members, member) ?? {}).map(
            ([name, chosen]) => [name, aliasOf(name, member, parts), chosen] as const,
        ),
    ];
    return Object.fromEntries(
        named
            .filter(([, alias]) => Object.hasOwn(data, alias))
            .map(([name, alias, chosen]) => [name, shapeAnswer(data[alias], chosen)]),
    );
}
