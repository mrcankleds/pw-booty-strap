// Bundles a schema and its `$ref`s under a policy, because an OpenAPI document is untrusted input.
//
// The ref parser has no resolver hooks: it reads every external `$ref` it meets. So this module
// first walks the references itself, applies the policy to each, and only then lets the parser
// bundle documents that have already been vetted.

import { $RefParser } from '@hey-api/json-schema-ref-parser';
import { realpath, stat } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { safeUrl } from '../../../../log/format.ts';
import { isInside } from '../../../../lib/files/index.ts';
import { LoadBudget, type IBundleOptions } from './budget.ts';
import { fetchDocument, vetUrlRef } from './download.ts';
import { detectSpecVersion } from '../detect-version.ts';
import { brokenRefs, collectRefs, isRecord, type TJsonObject } from '../json.ts';
import { RefPolicyError } from './ref-policy-error.ts';
import { chargeUnfolded, warnAboutMergeKeys } from './yaml.ts';

/**
 * Matches a reference that starts with a URL scheme such as `https:` or `file:`. Two or more
 * characters are required, so a Windows drive letter is not mistaken for a scheme.
 *
 * @internal
 */
const SCHEME = /^[a-z][a-z\d+.-]+:/iu;

/**
 * Collects every `$ref` value that points outside the document it appears in.
 *
 * @param node - Any JSON value.
 * @returns The external references, in document order.
 *
 * @internal
 */
export function collectExternalRefs(node: unknown): string[] {
    return collectRefs(node).filter((ref) => !ref.startsWith('#'));
}

/**
 * Warns about the references in a document that point at nothing. The parser puts an empty schema in
 * their place, so nothing would be checked and nobody would know.
 *
 * @param document - The document.
 * @param options - Where the warnings go.
 * @returns The references.
 */
function warnAboutBrokenRefs(document: TJsonObject, options: IBundleOptions): readonly string[] {
    const broken = brokenRefs(document);
    for (const ref of broken) {
        options.warn?.(
            `The $ref "${ref}" points at nothing in the schema, so what uses it is not checked and may have no tests. Correct the name in the schema.`,
        );
    }
    return broken;
}

/**
 * Bundles a schema. The parser crashes on a reference into a section that does not exist, such as
 * `#/definitions/User` in OpenAPI 3, so the references that point at nothing explain its error.
 *
 * @param bundle - Runs the parser.
 * @param broken - The references that point at nothing.
 * @returns What the parser made.
 * @throws An `Error` that names the references, or the parser's own error when there are none.
 */
async function explained(
    bundle: () => Promise<unknown>,
    broken: readonly string[],
): Promise<unknown> {
    try {
        return await bundle();
    } catch (error: unknown) {
        if (broken.length === 0) {
            throw error;
        }
        const refs = broken.map((ref) => `"${ref}"`).join(', ');
        throw new Error(
            `The schema could not be read, because these $refs point at nothing in it: ${refs}. Correct them in the schema.`,
            { cause: error },
        );
    }
}

/**
 * Decodes a percent-encoded reference, or fails with a policy error.
 *
 * @param value - The path part of a reference.
 * @param ref - The whole reference, for the message.
 * @returns The decoded text.
 */
function decodeRef(value: string, ref: string): string {
    try {
        return decodeURIComponent(value);
    } catch (error: unknown) {
        throw new RefPolicyError(`The $ref "${safeUrl(ref)}" is not a valid path or URL.`, {
            cause: error,
        });
    }
}

/**
 * Reports whether a path is below any of the allowed directories.
 *
 * @param allowed - The real paths of the allowed directories.
 * @param path - The path to test.
 * @returns `true` when it is allowed.
 */
function isAllowed(allowed: readonly string[], path: string): boolean {
    return allowed.some((directory) => isInside(directory, path));
}

/**
 * Parses one file with the ref parser's JSON and YAML readers, without following its refs.
 *
 * @param path - The absolute path.
 * @param budget - The load's limits, charged with the file's size.
 * @returns The parsed document.
 * @throws An `Error` when the file, or the schema so far, is too large, also with its YAML aliases
 *   written out, or the file is unreadable or not an object.
 */
async function readFileDocument(path: string, budget: LoadBudget): Promise<TJsonObject> {
    const { size } = await stat(path);
    if (size > budget.limits.documentBytes) {
        throw new Error(
            `${path} is ${String(size)} bytes, over the ${String(budget.limits.documentBytes)} byte limit for schema files.`,
        );
    }
    budget.charge(size, path);
    const { schema } = await new $RefParser().parse({ pathOrUrlOrSchema: path });
    if (!isRecord(schema)) {
        throw new Error(`${path} is not an OpenAPI or Swagger document.`);
    }
    chargeUnfolded(schema, size, path, budget);
    return schema;
}

/**
 * Finds where a reference in a file points, and checks that the policy allows it.
 *
 * @param ref - The `$ref` value.
 * @param from - The file that contains it.
 * @param allowed - The real paths of the allowed directories.
 * @param projectRoot - The project root, for the message.
 * @returns The path the reference points at.
 * @throws A {@link RefPolicyError} for a URL, or a path outside the allowed directories.
 */
async function vetFileRef(
    ref: string,
    from: string,
    allowed: readonly string[],
    projectRoot: string,
): Promise<string> {
    if (SCHEME.test(ref)) {
        throw new RefPolicyError(
            `The $ref "${safeUrl(ref)}" in ${from} is a URL, but a schema file may only reference files inside the project. Download it into the project and reference the copy.`,
        );
    }
    const target = resolve(dirname(from), decodeRef(ref.split('#')[0] ?? '', ref));
    const refused = new RefPolicyError(
        `The $ref "${safeUrl(ref)}" in ${from} points outside the project (${projectRoot}) and the schema's own folder. Move the file inside the project, or inline it.`,
    );
    if (!isAllowed(allowed, target)) {
        throw refused;
    }
    let real: string;
    try {
        real = await realpath(target);
    } catch (error: unknown) {
        throw new Error(
            `The $ref "${safeUrl(ref)}" in ${from} points at ${target}, which cannot be read.`,
            {
                cause: error,
            },
        );
    }
    if (!isAllowed(allowed, real)) {
        throw refused;
    }
    return target;
}

/**
 * Bundles a schema file, pulling every external `$ref` into the one document.
 *
 * @remarks
 * Every reference, including nested ones, must be a file path that resolves (after symlinks)
 * inside the project root or the folder of the root schema file. URLs are refused.
 *
 * Files are de-duplicated by the path they are reached through, not by real path: the parser
 * resolves relative refs against the link path, so each link to a file must be vetted separately.
 *
 * Each file, and all files together, have a size limit; the load can be cancelled between files.
 *
 * @param path - The absolute path of a JSON or YAML file.
 * @param projectRoot - The project root.
 * @param options - Limits and cancellation.
 * @returns The bundled document.
 * @throws A {@link RefPolicyError} when a reference breaks the policy, or an `Error` when a file
 *   cannot be read or is not an object, a size limit is exceeded, or the load is cancelled.
 *
 * @public
 */
export async function bundleFile(
    path: string,
    projectRoot: string,
    options: IBundleOptions = {},
): Promise<TJsonObject> {
    const budget = new LoadBudget(options);
    const { documents: maxDocuments } = budget.limits;
    const root = resolve(path);
    const allowed = await Promise.all(
        [projectRoot, dirname(root)].map(async (directory) => realpath(directory)),
    );
    const seen = new Set<string>();
    const queue = [root];
    const broken: string[] = [];
    for (let file = queue.pop(); file !== undefined; file = queue.pop()) {
        if (seen.has(file)) {
            continue;
        }
        if (seen.size >= maxDocuments) {
            throw new RefPolicyError(
                `${path} references more than ${String(maxDocuments)} files, which is more than a schema is allowed to pull in.`,
            );
        }
        budget.check(path);
        seen.add(file);
        const document = await readFileDocument(await realpath(file), budget);
        warnAboutMergeKeys(document, file, options.warn);
        broken.push(...warnAboutBrokenRefs(document, options));
        for (const ref of collectExternalRefs(document)) {
            queue.push(await vetFileRef(ref, file, allowed, projectRoot));
        }
    }
    const parser = new $RefParser();
    const bundled = await explained(async () => parser.bundle({ pathOrUrlOrSchema: root }), broken);
    for (const read of parser.$refs.paths()) {
        if (!isAllowed(allowed, await realpath(read))) {
            throw new RefPolicyError(
                `The schema ${path} read ${read}, which is outside the project and the schema's own folder.`,
            );
        }
    }
    if (!isRecord(bundled)) {
        throw new Error(`${path} is not an OpenAPI or Swagger document.`);
    }
    return bundled;
}

/**
 * A ref parser that is given the documents in advance, so that it never reads one itself.
 *
 * @internal
 */
class VettedParser extends $RefParser {
    /** The vetted documents by URL, apart from the root. */
    readonly #documents: ReadonlyMap<string, TJsonObject>;

    /**
     * Creates a parser that serves the given documents.
     *
     * @param documents - The vetted documents by URL, apart from the root.
     */
    public constructor(documents: ReadonlyMap<string, TJsonObject>) {
        super();
        this.#documents = documents;
    }

    /**
     * Parses the root as usual, then registers the vetted documents so that none is read again.
     *
     * @param input - The root, as for the base class `parse`.
     * @returns The parsed root.
     */
    public override async parse(
        input: Parameters<$RefParser['parse']>[0],
    ): ReturnType<$RefParser['parse']> {
        const result = await super.parse(input);
        for (const [url, document] of this.#documents) {
            const ref = this.$refs._add(url);
            ref.pathType = 'http';
            ref.value = document;
        }
        return result;
    }
}

/**
 * Downloads a schema and bundles it, resolving relative `$ref`s against the original URL.
 *
 * @remarks
 * Every request, redirect and reference must stay on the origin of the schema URL; file
 * references are refused. Each download has a timeout and a size limit, and so does the whole
 * load; it can also be cancelled.
 *
 * @param url - The schema URL.
 * @param options - Limits, cancellation and who downloads it.
 * @returns The self-contained bundled document.
 * @throws A {@link RefPolicyError} when the URL is not valid or holds credentials, or a reference
 *   or redirect breaks the policy, a {@link SchemaAccessError} when the server refuses access, or an
 *   `Error` when a download fails, a limit is exceeded, the
 *   load is cancelled or a document is not supported.
 *
 * @public
 */
export async function bundleUrl(url: string, options: IBundleOptions = {}): Promise<TJsonObject> {
    const budget = new LoadBudget(options);
    const { documents: maxDocuments } = budget.limits;
    if (!URL.canParse(url)) {
        // Not repeated: a URL that cannot be parsed cannot be cleared of credentials either.
        throw new RefPolicyError('The schema location is not a valid URL. Check it in the config.');
    }
    const rootUrl = new URL(url);
    const origin = rootUrl.origin;
    const rootHref = rootUrl.href;
    const root = await fetchDocument(rootHref, origin, budget, options.credential);
    detectSpecVersion(root);
    const documents = new Map<string, TJsonObject>();
    const queue: [string, TJsonObject][] = [[rootHref, root]];
    const broken: string[] = [];
    for (let item = queue.pop(); item !== undefined; item = queue.pop()) {
        const [from, document] = item;
        warnAboutMergeKeys(document, safeUrl(from), options.warn);
        broken.push(...warnAboutBrokenRefs(document, options));
        for (const ref of collectExternalRefs(document)) {
            const target = vetUrlRef(ref, from, origin);
            if (target === rootHref || documents.has(target)) {
                continue;
            }
            if (documents.size + 1 >= maxDocuments) {
                throw new RefPolicyError(
                    `${safeUrl(url)} references more than ${String(maxDocuments)} documents, which is more than a schema is allowed to pull in.`,
                );
            }
            const fetched = await fetchDocument(target, origin, budget, options.credential);
            documents.set(target, fetched);
            queue.push([target, fetched]);
        }
    }
    const parser = new VettedParser(documents);
    const bundled = await explained(
        async () =>
            parser.bundle({
                pathOrUrlOrSchema: root,
                resolvedInput: { path: rootHref, schema: root, type: 'json' },
            }),
        broken,
    );
    if (parser.$refs.paths().some((read) => !read.startsWith(`${origin}/`) && read !== origin)) {
        throw new RefPolicyError(`The schema ${safeUrl(url)} read a document from another origin.`);
    }
    if (!isRecord(bundled)) {
        throw new Error(`${safeUrl(url)} is not an OpenAPI or Swagger document.`);
    }
    return bundled;
}
