// What is known about the scalars of a schema: their TypeScript types and a valid value.

import type { GraphQLScalarType } from 'graphql';

/** What a scalar is in TypeScript. */
interface IScalar {
    /** The type in an answer. */
    readonly output: string;
    /** The type of an argument. */
    readonly input: string;
    /** The format whose sample texts fit it. */
    readonly format?: string;
}

/** A text. */
const TEXT: IScalar = { output: 'string', input: 'string' };
/** A number. */
const NUMBER: IScalar = { output: 'number', input: 'number' };
/** Servers send these as a text or as a number, to keep every digit. */
const PRECISE: IScalar = { output: 'string | number', input: 'string | number' };

/** The scalars of GraphQL itself. */
const BUILT_IN: Readonly<Record<string, IScalar>> = {
    ID: { output: 'string', input: 'string | number' },
    String: TEXT,
    Int: NUMBER,
    Float: NUMBER,
    Boolean: { output: 'boolean', input: 'boolean' },
};

/**
 * The usual names of a schema's own scalars, in lower case. A schema gives only the name of a scalar, so
 * any other one is `unknown`.
 */
const WELL_KNOWN: Readonly<Record<string, IScalar>> = {
    date: { ...TEXT, format: 'date' },
    datetime: { ...TEXT, format: 'date-time' },
    iso8601date: { ...TEXT, format: 'date' },
    iso8601datetime: { ...TEXT, format: 'date-time' },
    time: { ...TEXT, format: 'time' },
    duration: { ...TEXT, format: 'duration' },
    uuid: { ...TEXT, format: 'uuid' },
    guid: { ...TEXT, format: 'uuid' },
    url: { ...TEXT, format: 'url' },
    uri: { ...TEXT, format: 'uri' },
    email: { ...TEXT, format: 'email' },
    emailaddress: { ...TEXT, format: 'email' },
    html: TEXT,
    bigint: PRECISE,
    decimal: PRECISE,
    long: PRECISE,
};

/**
 * Finds what is known about a scalar.
 *
 * @param scalar - The scalar.
 * @returns Its types and format, or `undefined` for one with a name of its own.
 *
 * @internal
 */
export function scalarOf(scalar: GraphQLScalarType): IScalar | undefined {
    const { name } = scalar;
    if (Object.hasOwn(BUILT_IN, name)) {
        return BUILT_IN[name];
    }
    const usual = name.toLowerCase();
    return Object.hasOwn(WELL_KNOWN, usual) ? WELL_KNOWN[usual] : undefined;
}
