// Renders the values of the generated tests: a `data.ts` for the API and for each endpoint, and the
// `test-data.ts` that users edit.

import type { IApiTestKinds, IRefusalStatuses } from '../../../define-config.ts';
import { parameterNames } from '../../path-pattern.ts';
import type { IBodyShape } from '../analyse/operations/index.ts';
import {
    objectCode,
    sampleFields,
    sampleOf,
    type ISampleContext,
    type ISampleFields,
    givenExample,
} from '../analyse/values/index.ts';
import { mergedSchema, type IMergedSchema } from '../analyse/schemas.ts';
import { apiConstantOf } from '../output/emit-text.ts';
import { isRecord, type TJsonObject } from '../spec/json.ts';
import {
    comparableFields,
    identifierKind,
    itemIn,
    ownKeyIn,
    type IComparison,
} from './comparable-fields.ts';
import {
    anyOperation,
    identifierField,
    identifierSchema,
    identifierType,
    routeOf,
    type IEndpointModel,
    type ITestedOperation,
} from './endpoint-models.ts';
import { GENERATED_MARKER, keyOf, literal, quote } from '../../../generate/index.ts';

/** Where the files of one API are, as import paths from its generated tests. */
interface ITestImports {
    /** The API's own generated client, from the folder of the API's tests. */
    readonly client: string;
    /** The user's values, from the same folder. */
    readonly testData: string;
    /** The project's identities, from the same folder, when it has any. */
    readonly identities: string | undefined;
    /** The registry, which exports `test` and `expect`, from the folder of an endpoint. */
    readonly registry: string;
    /** The API's generated types, from the folder of an endpoint. */
    readonly types: string;
}

/** What the generated tests of one API are rendered from. */
export interface ITestInput {
    /** The API's slug. */
    readonly slug: string;
    /** The normalised document. */
    readonly document: TJsonObject;
    /** The endpoints, each after the one that it belongs to. */
    readonly models: readonly IEndpointModel[];
    /**
     * Whether the config keeps a kind of test.
     *
     * @param kind - The kind.
     * @returns `false` when it is left out.
     */
    readonly writes: (kind: keyof IApiTestKinds) => boolean;
    /** The statuses that the config counts as a refusal. */
    readonly refusals: IRefusalStatuses;
    /** Where the other files are. */
    readonly imports: ITestImports;
    /** Where users find the file with their values, relative to the project. */
    readonly testDataPath: string;
}

/** The methods that send a body. */
export type TBodyMethod = 'patch' | 'post' | 'put';

/**
 * Renders the lines that every generated test file starts with.
 *
 * @param input - The API.
 * @returns The lines.
 *
 * @internal
 */
export function testFileHeader(input: ITestInput): readonly string[] {
    return [
        GENERATED_MARKER,
        `// Regenerate with \`pw-booty-strap generate-api\`. Change values in ${input.testDataPath}.`,
        '',
    ];
}

/**
 * Writes a comment that text from a document cannot end.
 *
 * @param text - The text.
 * @returns The comment.
 */
function comment(text: string): string {
    return `/** ${text.replaceAll('*/', String.raw`*\/`).replaceAll(/\s+/gu, ' ')} */`;
}

/**
 * Finds the operation that sends a body with a method: on an item, or on an endpoint that holds one
 * thing.
 *
 * @param model - The endpoint.
 * @param method - The method.
 * @returns The operation, or `undefined` when generated tests do not send that body.
 *
 * @internal
 */
export function bodyOperation(
    model: IEndpointModel,
    method: TBodyMethod,
): ITestedOperation | undefined {
    const own = method === 'post' || model.isSingle ? model.own[method] : undefined;
    const operation = own ?? (method === 'post' ? undefined : model.item[method]);
    return operation?.hasBody === true ? operation : undefined;
}

/**
 * Whether a body is a JSON Patch: a list of changes instead of an object with fields.
 *
 * @param body - The body.
 * @returns `true` for a JSON Patch.
 */
function isPatchList(body: IBodyShape): boolean {
    return body.type?.includes('json-patch') === true;
}

/** What the only value of a body without fields is called, to make it. */
const WHOLE_BODY = 'text';

/**
 * Whether a body is JSON. Swagger 2.0 does not say it beside the body.
 *
 * @param body - The body.
 * @returns `true` for JSON.
 */
function isJson(body: IBodyShape): boolean {
    return body.type === undefined || /[/+]json\b/iu.test(body.type);
}

/**
 * Finds the media types of the files that a body can carry.
 *
 * @param body - The body.
 * @returns The types by the name of the field, or `undefined` for JSON, which carries no file.
 */
function filesOf(body: IBodyShape): ReadonlyMap<string, string> | undefined {
    return isJson(body) ? undefined : new Map([[WHOLE_BODY, body.type ?? ''], ...body.partTypes]);
}

/**
 * Finds the fields that an operation takes, so that tests can change them one at a time.
 *
 * @param operation - The operation.
 * @returns The schema of its body, or `undefined` when that is not JSON or is a list of changes.
 *
 * @internal
 */
export function fieldsSchema(operation: ITestedOperation): unknown {
    const { body } = operation.shape;
    return body !== undefined && isJson(body) && !isPatchList(body) ? body.schema : undefined;
}

/**
 * Names the function that makes the query and header parameters of an operation.
 *
 * @param operation - The operation.
 * @returns The name, or `undefined` when none of its parameters is required.
 *
 * @internal
 */
export function optionsName(operation: ITestedOperation): string | undefined {
    return requiredParameters(operation).length > 0 ? `${operation.id}Options` : undefined;
}

/**
 * Lists the query and header parameters that an operation needs.
 *
 * @param operation - The operation.
 * @returns The parameters.
 */
function requiredParameters(operation: ITestedOperation): ITestedOperation['shape']['parameters'] {
    return operation.shape.parameters.filter(
        ({ place, required }) => required && (place === 'query' || place === 'header'),
    );
}

/**
 * Lists the operations that the tests of an endpoint call.
 *
 * @param model - The endpoint.
 * @returns The operations, each once.
 */
function operationsOf(model: IEndpointModel): readonly ITestedOperation[] {
    const { own, item, streams } = model;
    return [
        ...Object.values(own),
        ...Object.values(item),
        ...streams
            .map(({ operation }) => operation)
            .filter(({ stream }) => stream?.isOnly === true),
    ];
}

/**
 * Lists the names that the `data.ts` of an endpoint can export.
 *
 * @param model - The endpoint.
 * @returns The names. Those that it has no use for are among them.
 *
 * @internal
 */
export function valueNames(model: IEndpointModel): readonly string[] {
    const { names } = model;
    const options = operationsOf(model).map(optionsName);
    return [
        names.parent,
        names.post,
        names.put,
        names.patch,
        ...options.filter((name) => name !== undefined),
        names.create,
    ];
}

/** The source of a value that is different each time that it is made. */
const ALWAYS_NEW = /unique(?:Text|Number)\(|crypto\.randomUUID\(\)/u;

/**
 * Finds the item in a request body.
 *
 * @param document - The whole document.
 * @param operation - The operation that sends it.
 * @param sentIn - The property that holds it, or `undefined` when the body is the item.
 * @returns The schema of the item, and its example. The `POST` of an endpoint may wrap its item in
 *   another way than the `PATCH`, or not at all.
 *
 * @internal
 */
export function itemSent(
    document: TJsonObject,
    operation: ITestedOperation,
    sentIn: string | undefined,
): { readonly schema: unknown; readonly example: unknown } {
    const { schema, example } = operation.shape.body ?? {};
    const { item, wrapper } = itemIn(document, schema);
    if (sentIn === undefined || wrapper === undefined) {
        return { schema, example };
    }
    const given = example ?? givenExample(document, schema);
    return { schema: item, example: isRecord(given) ? given[wrapper] : undefined };
}

/**
 * Lists the fields of a `PUT` or `PATCH` whose values differ from those that the `POST` creates the
 * record with.
 *
 * @param document - The whole document.
 * @param model - The endpoint.
 * @param method - The method that changes it.
 * @param compared - The fields to look at, and what holds them in the body.
 * @returns Those that a test can see a change in: all of them when no `POST` creates the record, and
 *   never the record's own identifier.
 *
 * @internal
 */
export function changedFields(
    document: TJsonObject,
    model: IEndpointModel,
    method: 'patch' | 'put',
    compared: Pick<IComparison, 'fields' | 'sentIn'>,
): readonly string[] {
    const { fields, sentIn } = compared;
    const post = bodyOperation(model, 'post');
    const change = bodyOperation(model, method);
    if (model.isSingle || post === undefined || change === undefined) {
        return fields;
    }
    const [created, changed] = [post, change].map((operation, variant) => {
        const { schema, example } = itemSent(document, operation, sentIn);
        const own = identifierField(document, model, schema);
        return sampleFields({ document, variant, own }, schema, example).fields;
    });
    const own = identifierField(document, model, itemSent(document, change, sentIn).schema);
    return fields.filter((name) => {
        const after = changed?.get(name);
        const isNew = after !== created?.get(name) || ALWAYS_NEW.test(after ?? '');
        return name !== own && after !== undefined && isNew;
    });
}

/**
 * Renders the `data.ts` of an API, which the tests of all its endpoints share.
 *
 * @param input - The API.
 * @returns The file content.
 *
 * @internal
 */
export function renderApiData(input: ITestInput): string {
    const { slug, imports } = input;
    const constant = apiConstantOf(slug);
    return [
        ...testFileHeader(input),
        "import { TestData } from 'pw-booty-strap/api';",
        `import { ${constant} } from ${quote(imports.client)};`,
        `import { TEST_DATA } from ${quote(imports.testData)};`,
        ...(imports.identities === undefined
            ? []
            : [`import { IDENTITIES } from ${quote(imports.identities)};`]),
        '',
        '/** Makes the values that the tests of each endpoint use, with yours over them. */',
        `export const DATA = new TestData(${[constant, 'TEST_DATA', ...(imports.identities === undefined ? [] : ['IDENTITIES'])].join(', ')});`,
        '',
    ].join('\n');
}

/**
 * Renders the `index.ts` of an API's tests, which exports the values of every endpoint.
 *
 * @param input - The API.
 * @param folders - The folders of the endpoints that have values.
 * @returns The file content.
 *
 * @internal
 */
export function renderDataIndex(input: ITestInput, folders: readonly string[]): string {
    return [
        ...testFileHeader(input),
        '// What the generated tests share. Tests of your own can use it too.',
        "export { DATA } from './data.js';",
        ...folders.map((folder) => `export * from ${quote(`./${folder}/data.js`)};`),
        '',
    ].join('\n');
}

/**
 * Renders the `data.ts` of one endpoint.
 *
 * @internal
 */
export class TestDataEmitter {
    /** The API. */
    readonly #input: ITestInput;
    /** The endpoint. */
    readonly #model: IEndpointModel;
    /** The request types that the file uses. */
    readonly #types = new Set<string>();

    /**
     * Creates an emitter.
     *
     * @param input - The API.
     * @param model - The endpoint.
     */
    public constructor(input: ITestInput, model: IEndpointModel) {
        this.#input = input;
        this.#model = model;
    }

    /**
     * Renders the file.
     *
     * @returns The file content, or `undefined` when the endpoint needs no values.
     */
    public render(): string | undefined {
        const { imports } = this.#input;
        const { parent } = this.#model;
        const body = this.#values().join('\n');
        if (body === '') {
            return undefined;
        }
        const helpers = ['sampleFile', 'uniqueNumber', 'uniqueText'].filter((name) =>
            body.includes(`${name}(`),
        );
        const createParent = parent?.names.create ?? '';
        return [
            ...testFileHeader(this.#input),
            ...(helpers.length === 0
                ? []
                : [`import { ${helpers.join(', ')} } from 'pw-booty-strap/api';`]),
            ...(this.#types.size === 0
                ? []
                : [
                      `import type { ${[...this.#types].sort().join(', ')} } from ${quote(imports.types)};`,
                  ]),
            "import { DATA } from '../data.js';",
            ...(parent !== undefined && body.includes(`, ${createParent});`)
                ? [`import { ${createParent} } from ${quote(`../${parent.names.folder}/data.js`)};`]
                : []),
            '',
            body,
        ].join('\n');
    }

    /**
     * Renders everything for the endpoint, in an order in which each part only uses earlier ones.
     *
     * @returns The lines.
     */
    #values(): readonly string[] {
        const model = this.#model;
        return [
            ...this.#parent(model),
            ...(['post', 'put', 'patch'] as const).flatMap((method) => this.#body(model, method)),
            ...operationsOf(model).flatMap((operation) => this.#options(model, operation)),
            ...this.#record(model),
        ];
    }

    /**
     * Renders the function that finds what an endpoint belongs to.
     *
     * @param model - The endpoint.
     * @returns The lines, or none for an endpoint whose path has no parameters.
     */
    #parent(model: IEndpointModel): readonly string[] {
        const { path, names, parent } = model;
        const operation =
            anyOperation(model.own) ?? model.streams.find(({ isItem }) => !isItem)?.operation;
        if (operation === undefined || parameterNames(path).length === 0) {
            return [];
        }
        this.#types.add(operation.requestType);
        const create = parent === undefined ? '' : `, ${parent.names.create}`;
        return [
            comment(`What ${path} belongs to.`),
            `export const ${names.parent} = DATA.parent<${identifierType(operation)}>(${quote(path)}${create});`,
            '',
        ];
    }

    /**
     * Renders the function that makes a request body.
     *
     * @param model - The endpoint.
     * @param method - The method that sends it.
     * @returns The lines, or none when the tests do not send that body.
     */
    #body(model: IEndpointModel, method: TBodyMethod): readonly string[] {
        const operation =
            bodyOperation(model, method) ??
            (method === 'post' ? this.#streamedPost(model) : undefined);
        if (operation === undefined) {
            return [];
        }
        this.#types.add(operation.requestType);
        const { sample, missing } = this.#sampleBody(model, method, operation);
        const needs = missing.length === 0 ? '' : `, ${literal(missing)}`;
        const made = sample ?? (missing.length === 0 ? undefined : '() => ({})');
        const values = made === undefined ? '' : `, ${made}${needs}`;
        return [
            comment(`A body that ${routeOf(operation)} accepts.`),
            `export const ${model.names[method]} = DATA.body<NonNullable<${operation.requestType}['body']>>(${quote(model.path)}, ${quote(method)}${values});`,
            '',
        ];
    }

    /**
     * Finds a `POST` that sends a body and only answers with a stream.
     *
     * @param model - The endpoint.
     * @returns The operation, if there is one.
     */
    #streamedPost(model: IEndpointModel): ITestedOperation | undefined {
        return model.streams
            .map(({ operation }) => operation)
            .find(({ method, hasBody }) => method === 'POST' && hasBody);
    }

    /**
     * Makes the values of a request body.
     *
     * @param model - The endpoint.
     * @param method - The method that sends it.
     * @param operation - The operation.
     * @returns A function as source text, when there are values, and the fields without one.
     */
    #sampleBody(
        model: IEndpointModel,
        method: TBodyMethod,
        operation: ITestedOperation,
    ): { readonly sample: string | undefined; readonly missing: readonly string[] } {
        const { document } = this.#input;
        const { body } = operation.shape;
        // A JSON Patch is a list of changes, which says nothing about the fields.
        if (body === undefined || isPatchList(body)) {
            return { sample: undefined, missing: [] };
        }
        const { schema, example } = body;
        const context: ISampleContext = {
            document,
            variant: method === 'post' ? 0 : 1,
            own: identifierField(document, model, schema),
            files: filesOf(body),
        };
        const merged = mergedSchema(document, schema);
        if (merged?.types[0] !== 'object' || merged.properties.size === 0) {
            const code = sampleOf(context, schema, WHOLE_BODY, example);
            return { sample: code === undefined ? undefined : `() => (${code})`, missing: [] };
        }
        const all = sampleFields(context, schema, example);
        const { fields, missing } = this.#fields(model, method, schema, merged, all);
        const lines = [...fields].map(([name, code]) => `    ${keyOf(name)}: ${code},`);
        return {
            sample: lines.length === 0 ? '() => ({})' : ['() => ({', ...lines, '})'].join('\n'),
            missing,
        };
    }

    /**
     * Decides which of the fields that could be sent are.
     *
     * @param model - The endpoint.
     * @param method - The method that sends them.
     * @param schema - The schema of the body.
     * @param merged - The same schema, merged.
     * @param all - Every field that could be sent.
     * @returns The fields. The item's own identifier is among them only when it is required.
     */
    #fields(
        model: IEndpointModel,
        method: TBodyMethod,
        schema: unknown,
        merged: IMergedSchema,
        all: ISampleFields,
    ): ISampleFields {
        const fields = new Map(all.fields);
        const own = identifierField(this.#input.document, model, schema);
        const code = own === undefined ? undefined : fields.get(own);
        if (own !== undefined && code !== undefined) {
            if (!merged.required.has(own)) {
                fields.delete(own);
            } else if (/^\d+$/u.test(code)) {
                fields.set(own, 'uniqueNumber()');
            }
        }
        const sample = { ...all, fields };
        return method === 'patch' && merged.required.size === 0
            ? this.#oneField(model, schema, sample)
            : sample;
    }

    /**
     * Picks one field for a `PATCH`, so that a test can see that the others stay as they were.
     *
     * @param model - The endpoint.
     * @param schema - The schema of the body.
     * @param all - Every field that could be sent.
     * @returns The field: a text that no other test uses, or else one that comes back in a response.
     */
    #oneField(model: IEndpointModel, schema: unknown, all: ISampleFields): ISampleFields {
        const read = (model.item.get ?? model.own.get)?.shape.response;
        const { document } = this.#input;
        const compared = comparableFields(document, schema, read);
        const comparable = new Set(compared.fields);
        const fields = [...all.fields];
        const visible = fields.filter(([name]) => comparable.has(name));
        const differing = new Set(changedFields(document, model, 'patch', compared));
        const chosen =
            visible.find(([, code]) => code.startsWith('uniqueText(')) ??
            visible.find(([name]) => differing.has(name)) ??
            visible[0] ??
            fields[0];
        return { fields: new Map(chosen === undefined ? [] : [chosen]), missing: [] };
    }

    /**
     * Renders the function that makes the query and header parameters that an operation needs.
     *
     * @param model - The endpoint.
     * @param operation - The operation.
     * @returns The lines, or none when it needs none.
     */
    #options(model: IEndpointModel, operation: ITestedOperation): readonly string[] {
        const name = optionsName(operation);
        if (name === undefined) {
            return [];
        }
        const values = { query: new Map<string, string>(), header: new Map<string, string>() };
        const missing: string[] = [];
        for (const parameter of requiredParameters(operation)) {
            const { document } = this.#input;
            const { example, name: key, place, schema } = parameter;
            const code = sampleOf({ document, variant: 0 }, schema, key, example);
            if (code === undefined) {
                missing.push(key);
            } else {
                values[place === 'header' ? 'header' : 'query'].set(key, code);
            }
        }
        this.#types.add(operation.requestType);
        const sample = `() => ({ query: ${objectCode(values.query)}, headers: ${objectCode(values.header)} })`;
        const needs = missing.length === 0 ? '' : `, ${literal(missing)}`;
        const kinds = ['query', 'headers']
            .filter((kind) =>
                requiredParameters(operation).some(
                    ({ place }) => (place === 'header' ? 'headers' : 'query') === kind,
                ),
            )
            .map(quote)
            .join(' | ');
        return [
            comment(`The parameters that ${routeOf(operation)} needs.`),
            `export const ${name} = DATA.options<Pick<${operation.requestType}, ${kinds}>>(${quote(model.path)}, ${quote(operation.method.toLowerCase())}, ${sample}${needs});`,
            '',
        ];
    }

    /**
     * Renders the function that creates an item.
     *
     * @param model - The endpoint.
     * @returns The lines, or none for an endpoint without items.
     */
    #record(model: IEndpointModel): readonly string[] {
        const { path, itemPath, names } = model;
        if (itemPath === undefined) {
            return [];
        }
        const { post } = model.own;
        const typed =
            anyOperation(model.item) ?? model.streams.find(({ isItem }) => isItem)?.operation;
        if (typed !== undefined) {
            this.#types.add(typed.requestType);
        }
        const type = typed === undefined ? 'unknown' : identifierType(typed);
        const start = `export const ${names.create} = DATA.record<${type}>(${quote(path)}, ${quote(itemPath)}`;
        if (post === undefined) {
            return [
                comment(`The item of ${path} to test with, from your values.`),
                `${start});`,
                '',
            ];
        }
        const options = optionsName(post);
        const parts = [
            ...(post.hasBody ? [`body: ${names.post}`] : []),
            ...(options === undefined ? [] : [`options: ${options}`]),
            ...(parameterNames(path).length === 0 ? [] : [`parent: ${names.parent}`]),
            ...this.#identifierPart(itemPath, post, typed),
        ];
        return [
            comment(`Creates ${names.one} for a test to use, and gives its identifier.`),
            `${start}, { ${parts.join(', ')} });`,
            '',
        ];
    }

    /**
     * Says which type the path of an item needs, when the answer to the `POST` gives the identifier in
     * another one. Without one in its body, only the `Location` header tells it, which is text.
     *
     * @param itemPath - The path of an item.
     * @param post - The operation that creates an item.
     * @param item - An operation on an item.
     * @returns The setting, or none when nothing has to be converted.
     */
    #identifierPart(
        itemPath: string,
        post: ITestedOperation,
        item: ITestedOperation | undefined,
    ): readonly string[] {
        const { document } = this.#input;
        const needed =
            item === undefined ? undefined : identifierKind(document, identifierSchema(item));
        const created = itemIn(document, post.shape.response).item;
        const key = ownKeyIn(document, created, itemPath);
        const given =
            key === undefined
                ? 'text'
                : identifierKind(document, mergedSchema(document, created)?.properties.get(key));
        return needed === undefined || given === undefined || needed === given
            ? []
            : [`isNumbered: ${String(needed === 'number')}`];
    }
}

/**
 * Renders `test-data.ts`, created once for the user to fill in.
 *
 * @param slug - The API's slug.
 * @param models - The API's endpoints, for the example.
 * @returns The file content.
 *
 * @internal
 */
export function renderTestData(slug: string, models: readonly IEndpointModel[]): string {
    const example = models.find((model) => bodyOperation(model, 'post') !== undefined);
    return [
        '// Created once by pw-booty-strap. It is yours to edit and is never overwritten.',
        `// The generated tests of the ${slug} API use these values instead of those from its schema.`,
        "import type { TApiTestData } from 'pw-booty-strap/api';",
        "import type { test } from '../index.js';",
        '',
        '/** Your values, by endpoint. A skipped test says what to add. */',
        `export const TEST_DATA: TApiTestData<${quote(slug)}, typeof test> = {`,
        ...(example === undefined
            ? []
            : [
                  `    // ${quote(example.path)}: { post: { … }, skip: { 'The title of a test': 'The reason' } },`,
              ]),
        '};',
        '',
    ].join('\n');
}
