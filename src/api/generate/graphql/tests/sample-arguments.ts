// Makes arguments that a query or a mutation accepts, or refuses, as source text.

import { capitalised } from '../../../../lib/values/index.ts';
import {
    getNamedType,
    getNullableType,
    isEnumType,
    isInputObjectType,
    isListType,
    isObjectType,
    isRequiredArgument,
    isRequiredInputField,
    isScalarType,
    type GraphQLArgument,
    type GraphQLField,
    type GraphQLInputField,
    type GraphQLInputType,
    type GraphQLNamedType,
    type GraphQLOutputType,
    type GraphQLSchema,
} from 'graphql';
import { keyOf, quote } from '../../../../generate/index.ts';
import { textOf } from '../../analyse/values/index.ts';
import { fieldsIn, isComposite } from '../emit-schema.ts';
import { scalarOf } from '../scalars.ts';

/** The arguments of one call. */
export interface ISampleArguments {
    /** The source text of an object with the arguments that the schema says enough about. */
    readonly code: string;
    /** The required ones that it does not, with the source text that finds one, if there is a way. */
    readonly needs: ReadonlyMap<string, string | undefined>;
}

/** What a mutation does, or `read` for a query. */
export type TEffect = 'create' | 'delete' | 'read' | 'update';

/** What a sample is made for. */
interface ISampleContext {
    /** The schema. */
    readonly schema: GraphQLSchema;
    /** The API's slug. */
    readonly slug: string;
    /** The query or mutation that takes the arguments. */
    readonly field: GraphQLField<unknown, unknown>;
    /** What it does. */
    readonly effect: TEffect;
}

/** The numbers and answers that fit the scalars of GraphQL itself. */
const PLAIN: Readonly<Record<string, string>> = { Int: '1', Float: '1', Boolean: 'true' };

/** The end of the name of an argument that names something else. */
const REFERENCE = /^(?<owner>.+?)_?id$/iu;

/**
 * Finds the way to something with an identifier in what a query gives: the thing itself in a list, or in
 * a page of a list.
 *
 * @param type - What the query gives.
 * @param wanted - The name of the type to find.
 * @returns The selection and the way to the identifier, both as source text, or `undefined`.
 */
function wayTo(
    type: GraphQLOutputType,
    wanted: string,
): { readonly selection: string; readonly way: string } | undefined {
    const bare = getNullableType(type);
    const named = getNamedType(type);
    if (isListType(bare)) {
        return named.name === wanted ? { selection: '{ id: true }', way: '?.[0]?.id' } : undefined;
    }
    if (!isObjectType(named)) {
        return undefined;
    }
    const { edges, nodes } = named.getFields();
    const edge = edges === undefined ? undefined : getNamedType(edges.type);
    const node = isObjectType(edge) ? edge.getFields()['node'] : undefined;
    if (nodes !== undefined && getNamedType(nodes.type).name === wanted) {
        return { selection: '{ nodes: { id: true } }', way: '?.nodes?.[0]?.id' };
    }
    return node !== undefined && getNamedType(node.type).name === wanted
        ? { selection: '{ edges: { node: { id: true } } }', way: '?.edges?.[0]?.node?.id' }
        : undefined;
}

/**
 * Whether a type is a thing with an identifier.
 *
 * @param type - The type, if the schema has it.
 * @returns `true` when it has an `id`.
 */
function hasId(type: GraphQLNamedType | undefined): boolean {
    return isComposite(type) && fieldsIn(type).some(({ name }) => name === 'id');
}

/**
 * Names the type of the thing that an argument identifies, if a test may use one that was there before it.
 *
 * @remarks
 * A mutation never gets the thing that it changes or deletes this way. Only one that creates something
 * does, for what that belongs to, such as `productId`.
 *
 * @param context - What the sample is for.
 * @param name - The name of the argument, such as `id` or `productId`.
 * @returns The name of the type, or `undefined` when the test could harm what it finds.
 */
function typeToFind(context: ISampleContext, name: string): string | undefined {
    const { field, effect } = context;
    const owner = REFERENCE.exec(name)?.groups?.['owner'];
    if (owner === undefined) {
        return effect === 'read' ? getNamedType(field.type).name : undefined;
    }
    return effect === 'read' || effect === 'create' ? capitalised(owner) : undefined;
}

/**
 * Writes a function that finds an identifier by listing what has one.
 *
 * @param context - What the sample is for.
 * @param name - The name of the argument, such as `id` or `productId`.
 * @returns The function as source text, or `undefined` when no query lists that without arguments, or
 * the test could harm what it finds.
 */
function finderOf(context: ISampleContext, name: string): string | undefined {
    const { schema, slug } = context;
    const wanted = typeToFind(context, name);
    const query = schema.getQueryType();
    if (!query || wanted === undefined || !hasId(schema.getType(wanted))) {
        return undefined;
    }
    for (const list of fieldsIn(query)) {
        const found = list.args.some(isRequiredArgument) ? undefined : wayTo(list.type, wanted);
        if (found !== undefined) {
            const args = list.args.length === 0 ? '' : '{}, ';
            const call = `api.${slug}.query.${list.name}(${args}${found.selection})`;
            return `async ({ api }) => (await ${call})${found.way}`;
        }
    }
    return undefined;
}

/** Makes the arguments of one call, and collects those that the schema does not say enough about. */
class SampleWriter {
    /** The required values that are missing, by their path. */
    public readonly needs = new Map<string, string | undefined>();
    /** What the sample is for. */
    readonly #context: ISampleContext;

    /**
     * Starts a sample.
     *
     * @param context - What it is for.
     */
    public constructor(context: ISampleContext) {
        this.#context = context;
    }

    /**
     * Writes an object with the required ones of some members.
     *
     * @param members - The arguments, or the fields of an input.
     * @param path - Where the object is, with a dot at the end, or nothing for the arguments.
     * @param isRequired - Tells whether one has to be given.
     * @returns The object as source text.
     */
    public object<TMember extends GraphQLArgument | GraphQLInputField>(
        members: readonly TMember[],
        path: string,
        isRequired: (member: TMember) => boolean,
    ): string {
        const written = members.filter(isRequired).flatMap(({ name, type }) => {
            const value = this.#value(type, name, `${path}${name}`);
            return value === undefined ? [] : [`${keyOf(name)}: ${value}`];
        });
        return written.length === 0 ? '{}' : `{ ${written.join(', ')} }`;
    }

    /**
     * Writes one value.
     *
     * @param type - Its type.
     * @param name - The name of the argument or field, which a text starts with.
     * @param path - Where it is.
     * @returns The value as source text, or `undefined` when it is missing.
     */
    #value(type: GraphQLInputType, name: string, path: string): string | undefined {
        const bare = getNullableType(type);
        if (isListType(bare)) {
            // A path cannot point into a list, so a list that needs a value is missing as a whole.
            const inner = new SampleWriter(this.#context);
            const item = inner.#value(bare.ofType, name, path);
            if (item !== undefined && inner.needs.size === 0) {
                return `[${item}]`;
            }
            this.needs.set(path, undefined);
            return undefined;
        }
        const named = getNamedType(bare);
        if (isInputObjectType(named)) {
            const fields = Object.values(named.getFields());
            // The first field stands for an input that takes exactly one.
            const isRequired = named.isOneOf
                ? (field: GraphQLInputField): boolean => field === fields[0]
                : isRequiredInputField;
            return this.#isInside(named.name)
                ? undefined
                : this.#within(named.name, () => this.object(fields, `${path}.`, isRequired));
        }
        const value = isEnumType(named)
            ? this.#enumValue(named.getValues().map((entry) => entry.name))
            : this.#scalar(named.name, name);
        if (value === undefined) {
            const isReference = /id$/iu.test(name);
            this.needs.set(path, isReference ? finderOf(this.#context, name) : undefined);
        }
        return value;
    }

    /** The inputs that are being written, to stop at one that holds itself. */
    readonly #open = new Set<string>();

    /**
     * Whether an input is being written already.
     *
     * @param name - Its name.
     * @returns `true` inside itself.
     */
    #isInside(name: string): boolean {
        return this.#open.has(name);
    }

    /**
     * Writes an input, and remembers that it is being written.
     *
     * @param name - Its name.
     * @param write - Writes it.
     * @returns What `write` gives.
     */
    #within(name: string, write: () => string): string {
        this.#open.add(name);
        const written = write();
        this.#open.delete(name);
        return written;
    }

    /**
     * Writes a value of an enum.
     *
     * @param values - The values.
     * @returns The first one.
     */
    #enumValue(values: readonly string[]): string | undefined {
        const [first] = values;
        return first === undefined ? undefined : quote(first);
    }

    /**
     * Writes a value of a scalar.
     *
     * @param type - The name of the scalar.
     * @param name - The name of the argument or field.
     * @returns The value, or `undefined` for an identifier or a scalar that nothing is known about.
     */
    #scalar(type: string, name: string): string | undefined {
        if (Object.hasOwn(PLAIN, type)) {
            return PLAIN[type];
        }
        const scalar = this.#context.schema.getType(type);
        const known = isScalarType(scalar) ? scalarOf(scalar) : undefined;
        if (
            known === undefined ||
            type === 'ID' ||
            (type === 'String' && /(?:^i|I)d$/u.test(name))
        ) {
            return undefined;
        }
        if (known.input !== 'string') {
            return '1';
        }
        const format = known.format ?? formatOf(name);
        return textOf(format === undefined ? {} : { format }, name, 0);
    }
}

/**
 * Guesses the format of a text from its name.
 *
 * @param name - The name of the argument or field.
 * @returns The format, or `undefined` for any text.
 */
function formatOf(name: string): string | undefined {
    if (/e-?mail/iu.test(name)) {
        return 'email';
    }
    return /ur[il]$/iu.test(name) ? 'url' : undefined;
}

/**
 * Makes the arguments that a query or a mutation accepts.
 *
 * @param context - The query or mutation, and what it does.
 * @returns The arguments. Optional ones are left out.
 *
 * @internal
 */
export function sampleArguments(context: ISampleContext): ISampleArguments {
    const writer = new SampleWriter(context);
    const code = writer.object(context.field.args, '', isRequiredArgument);
    return { code, needs: writer.needs };
}

/**
 * Makes a wrong value for each argument that has a type to break.
 *
 * @param field - The query or mutation.
 * @returns The value as source text, by the name of the argument.
 *
 * @internal
 */
export function wrongArguments(field: GraphQLField<unknown, unknown>): ReadonlyMap<string, string> {
    return new Map(
        field.args.flatMap(({ name, type }): (readonly [string, string])[] => {
            const named = getNamedType(type);
            if (isInputObjectType(named)) {
                return [[name, "'wrong'"]];
            }
            // Only the server knows what a scalar of its own accepts.
            const isKnown =
                isEnumType(named) || /^(?:Boolean|Float|ID|Int|String)$/u.test(named.name);
            return isKnown ? [[name, '{ wrong: true }']] : [];
        }),
    );
}
