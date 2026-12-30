// Downloads the documents of a schema loaded from a URL: same-origin redirects only, within a
// time and size limit, and vets the `$ref`s found in them.

import { safeUrl } from '../../../../log/format.ts';
import { LoadBudget, type IBundleOptions, type ISchemaCredential } from './budget.ts';
import { isRecord, type TJsonObject } from '../json.ts';
import { explainNetworkError } from './network-error.ts';
import { RefPolicyError } from './ref-policy-error.ts';
import { SchemaAccessError } from './SchemaAccessError.ts';
import { chargeUnfolded, parseYaml } from './yaml.ts';

/**
 * The most redirects that are followed for one document.
 *
 * @internal
 */
const MAX_REDIRECTS = 5;

/**
 * Asks for JSON, which servers that offer both should send, and accepts what else there is, because
 * some servers refuse a request that does not accept their YAML.
 *
 * @internal
 */
const ACCEPT = 'application/json, */*;q=0.1';

/**
 * Refuses a URL that holds a user name or password.
 *
 * @remarks
 * `fetch` refuses such a URL too, but quotes it, password included, in its error.
 *
 * @param url - The URL about to be requested.
 * @throws A {@link RefPolicyError}, whose message holds neither.
 */
function assertNoCredentials(url: URL): void {
    if (url.username !== '' || url.password !== '') {
        throw new RefPolicyError(
            `${safeUrl(url.href)} was given with a user name or password, which is not supported. Set \`schema: { url, identity }\` to download it as one of your identities.`,
        );
    }
}

/**
 * Builds the headers of a request with a credential.
 *
 * @param base - The other headers.
 * @param name - The header of the credential.
 * @param value - The credential.
 * @returns The headers.
 * @throws A {@link SchemaAccessError} when HTTP does not allow the value. `Headers` refuses it too,
 *   but quotes it in its error.
 */
function headersWith(base: Readonly<Record<string, string>>, name: string, value: string): Headers {
    const headers = new Headers(base);
    try {
        headers.set(name, value);
    } catch {
        throw new SchemaAccessError(
            `The token for the ${name} header has characters that a header cannot hold, such as a line break.`,
        );
    }
    return headers;
}

/**
 * Sends one request, as an identity when there is one. A refused token is renewed once, because a
 * saved one may have been withdrawn.
 *
 * @param url - The URL, whose origin has been checked.
 * @param budget - The load's limits and deadline.
 * @param credential - Who downloads the schema, if not nobody.
 * @param question - A JSON body to post, for a schema that has to be asked for.
 * @returns The response, which may be a redirect.
 * @throws What {@link explainNetworkError} makes of the error, when there is no response.
 */
async function request(
    url: URL,
    budget: LoadBudget,
    credential: ISchemaCredential | undefined,
    question: string | undefined,
): Promise<Response> {
    const asked = question === undefined ? {} : { method: 'POST', body: question };
    const base = {
        accept: ACCEPT,
        ...(question === undefined ? {} : { 'content-type': 'application/json' }),
    };
    const send = async (headers: Headers): Promise<Response> => {
        try {
            return await fetch(url.href, {
                ...asked,
                headers,
                redirect: 'manual',
                signal: budget.request(),
            });
        } catch (error: unknown) {
            throw explainNetworkError(error);
        }
    };
    if (credential === undefined) {
        return send(new Headers(base));
    }
    const value = await credential.read();
    const response = await send(headersWith(base, credential.header, value));
    if (response.status !== 401) {
        return response;
    }
    const renewed = await credential.read(value);
    if (renewed === value) {
        return response;
    }
    await response.body?.cancel();
    return send(headersWith(base, credential.header, renewed));
}

/**
 * Checks that a server gave the document that was asked for.
 *
 * @param response - The response, which is not a redirect.
 * @param label - The URL to show in the message.
 * @param credential - Who asked for the schema, if not nobody.
 * @throws A {@link SchemaAccessError} for a `401` or `403`, or an `Error` for another failure.
 */
async function assertAnswered(
    response: Response,
    label: string,
    credential: ISchemaCredential | undefined,
): Promise<void> {
    if (response.ok) {
        return;
    }
    await response.body?.cancel();
    const answer = `${label} answered ${String(response.status)} ${response.statusText}.`;
    if (response.status !== 401 && response.status !== 403) {
        throw new Error(answer);
    }
    const advice =
        credential === undefined
            ? 'If it needs a sign-in, set `schema: { url, identity }` to download it as one of your identities.'
            : `Check that the identity "${credential.identity}" may read it.`;
    throw new SchemaAccessError(
        `${answer} ${advice} To use the last snapshot instead, pass --offline.`,
    );
}

/**
 * Downloads a document, following only same-origin redirects, within a time and size limit.
 *
 * @param url - The document URL.
 * @param origin - The only origin that may be contacted.
 * @param budget - The load's limits and deadline.
 * @param credential - Who downloads the schema, if not nobody.
 * @param question - A JSON body to post, for a schema that has to be asked for.
 * @returns The response text.
 * @throws A {@link RefPolicyError} for a redirect to another origin or a URL that holds
 *   credentials, a {@link SchemaAccessError} when access is refused, or an `Error` when the request fails, times out, or the body is too large.
 */
async function download(
    url: string,
    origin: string,
    budget: LoadBudget,
    credential: ISchemaCredential | undefined,
    question?: string,
): Promise<string> {
    let current = new URL(url);
    for (let hop = 0; hop <= MAX_REDIRECTS; hop += 1) {
        assertNoCredentials(current);
        const response = await request(current, budget, credential, question);
        if (response.status >= 300 && response.status < 400) {
            const location = response.headers.get('location');
            await response.body?.cancel();
            if (location === null || !URL.canParse(location, current.href)) {
                throw new Error(`${safeUrl(current.href)} redirected without a usable location.`);
            }
            current = new URL(location, current);
            if (current.origin !== origin) {
                throw new RefPolicyError(
                    `${safeUrl(url)} redirects to ${safeUrl(current.href)}, which is a different origin from ${origin}. Use the final URL as the schema.`,
                );
            }
            continue;
        }
        await assertAnswered(response, safeUrl(current.href), credential);
        return readCapped(response, safeUrl(current.href), budget);
    }
    throw new Error(`${safeUrl(url)} redirected more than ${String(MAX_REDIRECTS)} times.`);
}

/**
 * Reads a response body as text, stopping when it exceeds a size limit.
 *
 * @param response - The response.
 * @param label - The URL to show in the message.
 * @param budget - The load's limits, charged with each chunk.
 * @returns The body text.
 * @throws An `Error` when the body is larger than {@link IBundleLimits.documentBytes}, or takes
 *   the schema over {@link IBundleLimits.totalBytes}.
 */
async function readCapped(response: Response, label: string, budget: LoadBudget): Promise<string> {
    const { documentBytes } = budget.limits;
    const tooLarge = new Error(
        `${label} is larger than the ${String(documentBytes)} byte limit for schemas.`,
    );
    if (Number(response.headers.get('content-length') ?? 0) > documentBytes) {
        await response.body?.cancel();
        throw tooLarge;
    }
    const body: ReadableStream<Uint8Array> | null = response.body;
    const chunks: Uint8Array[] = [];
    let total = 0;
    if (body !== null) {
        const reader = body.getReader();
        for (let chunk = await reader.read(); !chunk.done; chunk = await reader.read()) {
            total += chunk.value.byteLength;
            if (total > documentBytes) {
                await reader.cancel();
                throw tooLarge;
            }
            try {
                budget.charge(chunk.value.byteLength, label);
            } catch (error: unknown) {
                await reader.cancel();
                throw error;
            }
            chunks.push(chunk.value);
        }
    }
    return new TextDecoder().decode(Buffer.concat(chunks));
}

/**
 * Parses the text of a document: JSON, or else YAML.
 *
 * @param text - The text.
 * @param label - The URL to show in the message.
 * @param budget - The load's limits, charged with what YAML aliases add.
 * @returns The parsed value, the same as a snapshot of it would give.
 * @throws An `Error` when the text is neither, or is too large with its aliases written out.
 */
async function parseDocument(text: string, label: string, budget: LoadBudget): Promise<unknown> {
    try {
        return JSON.parse(text);
    } catch {
        // YAML then, or not a schema at all.
    }
    let document: unknown;
    try {
        document = await parseYaml(text);
    } catch (error: unknown) {
        throw new Error(
            `${label} did not return JSON or YAML. If it is a page that displays the schema, such as Swagger UI, use the address of the schema itself.`,
            { cause: error },
        );
    }
    chargeUnfolded(document, text.length, label, budget);
    return JSON.parse(JSON.stringify(document));
}

/**
 * Downloads and parses one JSON or YAML document.
 *
 * @param url - The document URL.
 * @param origin - The only origin that may be contacted.
 * @param budget - The load's limits and deadline.
 * @param credential - Who downloads the schema, if not nobody.
 * @returns The parsed object.
 * @throws A {@link SchemaAccessError} when access is refused, or an `Error` when the response is not an object in JSON or YAML, or the load was cancelled or ran
 *   out of time.
 *
 * @internal
 */
export async function fetchDocument(
    url: string,
    origin: string,
    budget: LoadBudget,
    credential: ISchemaCredential | undefined,
): Promise<TJsonObject> {
    let text: string;
    try {
        text = await download(url, origin, budget, credential);
    } catch (error: unknown) {
        // A whole-load abort surfaces as a bare abort error; say which limit ended it.
        budget.check(safeUrl(url));
        throw error;
    }
    const document = await parseDocument(text, safeUrl(url), budget);
    if (!isRecord(document)) {
        throw new Error(`${safeUrl(url)} is not an OpenAPI or Swagger document.`);
    }
    return document;
}

/**
 * Downloads one text under the same rules as a bundled schema: same-origin redirects only, within a time
 * and size limit.
 *
 * @param url - The address.
 * @param options - Limits, cancellation and who downloads it.
 * @param question - A JSON body to post, for a schema that has to be asked for.
 * @returns The text.
 * @throws A {@link RefPolicyError} for an address that is not valid, holds credentials or redirects to
 *   another origin, a {@link SchemaAccessError} when access is refused, or an `Error` when the download
 *   fails.
 *
 * @internal
 */
export async function downloadText(
    url: string,
    options: IBundleOptions,
    question?: string,
): Promise<string> {
    if (!URL.canParse(url)) {
        throw new RefPolicyError('The schema location is not a valid URL. Check it in the config.');
    }
    const budget = new LoadBudget(options);
    try {
        return await download(url, new URL(url).origin, budget, options.credential, question);
    } catch (error: unknown) {
        budget.check(safeUrl(url));
        throw error;
    }
}

/**
 * Resolves a reference found in a downloaded document and checks that it is allowed.
 *
 * @param ref - The `$ref` value.
 * @param from - The URL of the document that contains it.
 * @param origin - The only origin that may be contacted.
 * @returns The absolute URL of the referenced document, without a fragment.
 * @throws A {@link RefPolicyError} for a non-http(s) scheme, credentials, or another origin.
 *
 * @internal
 */
export function vetUrlRef(ref: string, from: string, origin: string): string {
    const shown = safeUrl(ref);
    if (ref !== ref.trim() || !URL.canParse(ref, from)) {
        throw new RefPolicyError(`The $ref "${shown}" in ${safeUrl(from)} is not a valid URL.`);
    }
    const target = new URL(ref, from);
    if (target.protocol !== 'http:' && target.protocol !== 'https:') {
        throw new RefPolicyError(
            `The $ref "${shown}" in ${safeUrl(from)} is not an http(s) URL. A schema downloaded from a URL may not reference local files.`,
        );
    }
    if (target.origin !== origin || target.username !== '' || target.password !== '') {
        throw new RefPolicyError(
            `The $ref "${shown}" in ${safeUrl(from)} points at a different origin from ${origin}. Download the schema to a file and reference the copies.`,
        );
    }
    target.hash = '';
    return target.href;
}
