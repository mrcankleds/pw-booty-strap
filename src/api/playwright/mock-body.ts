// Fills in what a mock body leaves out, from the response schema of its operation.

import * as z from 'zod';
import { definedOnly, isRecord, isUnknownArray } from '../../lib/values/index.ts';
import { formatText, limitOf, numberOf, textMatching } from '../generate/analyse/values/index.ts';
import {
    allowedValues,
    mergedSchema,
    targetOf,
    type IMergedSchema,
} from '../generate/analyse/schemas.ts';
import { splitWords } from '../generate/analyse/normalise/index.ts';
import { ownValue, type TJsonObject } from '../generate/spec/json.ts';
import type { IResponseSchema } from '../types/index.ts';

/** How many objects inside one another get every field, when they do not say which they require. */
const FULL_DEPTH = 3;

/** A uuid whose end says which value it is. */
const UUID_START = '00000000-0000-4000-8000-';

/** Where a value goes in the body. */
interface IPlace {
    /** The name of the field, which made-up texts are taken from. */
    readonly name: string;
    /** The position in a list, so that its items differ. */
    readonly index: number;
    /** The schemas around the value. One that needs itself cannot be made. */
    readonly around: readonly unknown[];
}

/** Makes the values that a JSON schema describes. */
class BodyMaker {
    /** The schema of the whole body, which holds those that it refers to. */
    readonly #document: TJsonObject;

    /**
     * Prepares to make values.
     *
     * @param document - The schema of the whole body.
     */
    public constructor(document: TJsonObject) {
        this.#document = document;
    }

    /**
     * Completes a value.
     *
     * @param node - Its schema.
     * @param given - What there is of it, or `undefined` for none.
     * @param place - Where it goes.
     * @returns The value, or `undefined` when none can be made.
     */
    public complete(node: unknown, given: unknown, place: IPlace): unknown {
        const schema = mergedSchema(this.#document, node);
        const isWhole = given !== undefined && !isRecord(given) && !isUnknownArray(given);
        if (schema === undefined || isWhole) {
            return given;
        }
        const target = targetOf(this.#document, node);
        // What is given ends by itself, so only made-up values can go round in circles.
        const around = given === undefined ? place.around : [];
        return around.includes(target)
            ? undefined
            : this.#filled(schema, given, { ...place, around: [...around, target] });
    }

    /**
     * Completes a value that is left out, or that has parts.
     *
     * @param schema - Its schema.
     * @param given - The object or list that there is, or `undefined` for none.
     * @param place - Where it goes.
     * @returns The value, or `undefined` when none can be made.
     */
    #filled(schema: IMergedSchema, given: unknown, place: IPlace): unknown {
        const { keywords, types } = schema;
        const choice: unknown = keywords['oneOf'] ?? keywords['anyOf'];
        if (isUnknownArray(choice)) {
            return this.#chosen(schema, choice, given, place);
        }
        if (isUnknownArray(given)) {
            return given.map((item, index) =>
                this.complete(keywords['items'], item, { ...place, index }),
            );
        }
        if (isRecord(given)) {
            return this.#object(schema, given, place);
        }
        return types[0] === 'object'
            ? this.#object(schema, {}, place)
            : this.#madeUp(schema, place);
    }

    /**
     * Completes a value with the first alternative that suits it.
     *
     * @param schema - The schema with the choice.
     * @param choice - The alternatives.
     * @param given - What there is of the value.
     * @param place - Where it goes.
     * @returns The value, or what was given when no alternative suits it.
     */
    #chosen(
        schema: IMergedSchema,
        choice: readonly unknown[],
        given: unknown,
        place: IPlace,
    ): unknown {
        const { properties, required } = schema;
        const shared = {
            type: 'object',
            properties: Object.fromEntries(properties),
            required: [...required],
        };
        for (const alternative of choice) {
            const node = properties.size === 0 ? alternative : { allOf: [shared, alternative] };
            const value = this.#suits(node, given) ? this.complete(node, given, place) : undefined;
            if (value !== undefined) {
                return value;
            }
        }
        return given;
    }

    /**
     * Whether an alternative can be the one that a value was meant for.
     *
     * @param node - The schema of the alternative.
     * @param given - What there is of the value.
     * @returns `false` when it has no such field, or does not allow the value of one.
     */
    #suits(node: unknown, given: unknown): boolean {
        const schema = mergedSchema(this.#document, node);
        if (!isRecord(given)) {
            return given === undefined || schema?.types[0] === 'array';
        }
        return Object.entries(given).every(([name, value]) => {
            const field = mergedSchema(this.#document, schema?.properties.get(name));
            const allowed = field === undefined ? undefined : allowedValues(field.keywords);
            return field !== undefined && (allowed === undefined || allowed.includes(value));
        });
    }

    /**
     * Completes an object with the fields that it requires, or with all of them when it does not say.
     *
     * @param schema - Its schema.
     * @param given - The fields that there are.
     * @param place - Where it goes.
     * @returns The object.
     */
    #object(schema: IMergedSchema, given: TJsonObject, place: IPlace): TJsonObject {
        const { properties, required } = schema;
        const own = definedOnly(given);
        const isFull = required.size === 0 && place.around.length <= FULL_DEPTH;
        const names = new Set([...(isFull ? properties.keys() : required), ...Object.keys(own)]);
        return Object.fromEntries(
            [...names].flatMap((name) => {
                const value = this.complete(properties.get(name), ownValue(own, name), {
                    ...place,
                    name,
                });
                // `null` may be allowed where nothing else can be made. The body is checked later.
                const isNeeded = value === undefined && required.has(name);
                return value === undefined && !isNeeded ? [] : [[name, value ?? null] as const];
            }),
        );
    }

    /**
     * Makes a value that is neither an object nor a choice.
     *
     * @param schema - Its schema.
     * @param place - Where it goes.
     * @returns The value, or `undefined` when none can be made.
     */
    #madeUp(schema: IMergedSchema, place: IPlace): unknown {
        const { keywords, types } = schema;
        const [allowed] = allowedValues(keywords) ?? [];
        if (allowed !== undefined) {
            return allowed;
        }
        switch (types[0]) {
            case 'array':
                return this.#list(keywords, place);
            case 'integer':
            case 'number':
                return numberOf(keywords, place.index);
            case 'boolean':
                return true;
            case 'string':
                return textFor(keywords, place);
            default:
                return undefined;
        }
    }

    /**
     * Makes a list with one item, or as many as it needs.
     *
     * @param keywords - The keywords of its schema.
     * @param place - Where it goes.
     * @returns The list, which is empty when no item can be made.
     */
    #list(keywords: TJsonObject, place: IPlace): readonly unknown[] {
        const most = limitOf(keywords, 'maxItems') ?? Infinity;
        const length = Math.min(Math.max(limitOf(keywords, 'minItems') ?? 0, 1), most);
        return Array.from({ length }, (_item, index) =>
            this.complete(keywords['items'], undefined, { ...place, index }),
        ).filter((item) => item !== undefined);
    }
}

/**
 * Makes a text: a date for a date, and otherwise the name of its field, such as `First name`.
 *
 * @param keywords - The keywords of its schema.
 * @param place - Where it goes.
 * @returns The text, or `undefined` when it has a pattern that is not met.
 */
function textFor(keywords: TJsonObject, place: IPlace): string | undefined {
    const { format, pattern } = keywords;
    const { name, index } = place;
    const count = index === 0 ? '' : String(index + 1);
    if (format === 'uuid') {
        return UUID_START + String(index + 1).padStart(12, '0');
    }
    if (format === 'email') {
        return `test${count}@example.com`;
    }
    const usual = formatText(format, index);
    if (usual !== undefined) {
        return usual;
    }
    if (typeof pattern === 'string') {
        return textMatching(pattern, keywords);
    }
    const words = splitWords(name).join(' ').toLowerCase();
    const text = `${words.charAt(0).toUpperCase()}${words.slice(1)} ${count}`.trim() || 'Text';
    return text
        .padEnd(limitOf(keywords, 'minLength') ?? 0, 'x')
        .slice(0, limitOf(keywords, 'maxLength'));
}

/**
 * Completes a mock body from its schema.
 *
 * @param schema - The response schema.
 * @param given - The part of the body that matters, or `undefined` for none.
 * @returns The body, or what was given when the schema is not one of Zod. It still has to be checked.
 *
 * @internal
 */
export function completeBody(schema: IResponseSchema, given: unknown): unknown {
    if (!(schema instanceof z.ZodType)) {
        return given;
    }
    // Inside a list, a schema that refers to itself has a name to refer to.
    const document = z.toJSONSchema(z.array(schema), { io: 'input', unrepresentable: 'any' });
    const place = { name: '', index: 0, around: [] };
    return new BodyMaker(document).complete(document.items, given, place);
}
