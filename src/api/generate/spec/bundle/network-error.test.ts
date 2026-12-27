import { describe, expect, test } from 'bun:test';
import { explainNetworkError } from './network-error.ts';

/** Builds the error that Node's `fetch` rejects with. */
function failedFetch(code: string): Error {
    return new TypeError('fetch failed', { cause: Object.assign(new Error('secret'), { code }) });
}

/** Returns the message that a user sees for a code. */
function messageFor(code: string): string {
    const explained = explainNetworkError(failedFetch(code));
    return explained instanceof Error ? explained.message : '';
}

describe('explainNetworkError', () => {
    test('names the code, without the text behind it', () => {
        expect(messageFor('ECONNREFUSED')).toBe(
            'fetch failed: ECONNREFUSED, so check that the server is running and that the URL is right',
        );
    });

    test('says how to trust a development certificate', () => {
        for (const code of [
            'DEPTH_ZERO_SELF_SIGNED_CERT',
            'SELF_SIGNED_CERT_IN_CHAIN',
            'UNABLE_TO_VERIFY_LEAF_SIGNATURE',
            'UNABLE_TO_GET_ISSUER_CERT_LOCALLY',
        ]) {
            expect(messageFor(code)).toContain('NODE_EXTRA_CA_CERTS');
        }
        // Trusting its issuer does not help with these.
        for (const code of ['CERT_HAS_EXPIRED', 'ERR_TLS_CERT_ALTNAME_INVALID']) {
            expect(messageFor(code)).not.toContain('NODE_EXTRA_CA_CERTS');
        }
    });

    test('leaves every other error as it is', () => {
        for (const error of [
            new DOMException('The load was cancelled', 'AbortError'),
            new TypeError('fetch failed', { cause: new Error('no code') }),
            'text',
        ]) {
            expect(explainNetworkError(error)).toBe(error);
        }
    });
});
