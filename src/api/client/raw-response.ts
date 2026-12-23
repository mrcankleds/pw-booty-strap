// Reads a response for a raw call: whatever its status and body are, without a schema.

import type { IRawResponse } from '../types/index.ts';

/** Matches a JSON media type, such as `application/json` or `application/problem+json`. */
const JSON_TYPE = /[/+]json\b/iu;

/**
 * Reads the body of a response as well as its content allows.
 *
 * @param response - The response, whose body is consumed.
 * @returns The parsed value for JSON, or for a body without a content type that parses as JSON. A
 *   `Blob` for a body that is not UTF-8 text, `undefined` for an empty one, and otherwise the text,
 *   which includes JSON that does not parse.
 */
async function readBody(response: Response): Promise<unknown> {
    const bytes = await response.arrayBuffer();
    if (bytes.byteLength === 0) {
        return undefined;
    }
    const type = response.headers.get('content-type') ?? '';
    let text: string;
    try {
        text = new TextDecoder('utf-8', { fatal: true }).decode(bytes);
    } catch {
        return new Blob([bytes], { type });
    }
    if (type !== '' && !JSON_TYPE.test(type)) {
        return text;
    }
    try {
        const parsed: unknown = JSON.parse(text);
        return parsed;
    } catch {
        return text;
    }
}

/**
 * Turns a response into what a raw call resolves with.
 *
 * @param response - The response, whose body is consumed.
 * @returns The status, the headers and the body.
 *
 * @internal
 */
export async function readRawResponse(response: Response): Promise<IRawResponse> {
    return {
        status: response.status,
        headers: response.headers,
        body: await readBody(response),
    };
}
