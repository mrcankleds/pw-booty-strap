import { describe, expect, test } from 'bun:test';
import { transportError } from './transport-error.ts';

describe('transportError', () => {
    test.each([
        ['connect ECONNREFUSED 127.0.0.1:1', 'ECONNREFUSED'],
        ['getaddrinfo ENOTFOUND certificate.example', 'ENOTFOUND'],
        ['connect EADDRNOTAVAIL 127.0.0.1:1 - Local (0.0.0.0:0)', 'no free port'],
        ['Request timed out after 30000ms', 'timed out'],
        ['Timeout 5000ms exceeded.', 'timed out'],
        ['self-signed certificate', 'TLS certificate'],
        ['Target page, context or browser has been closed', 'context was closed'],
    ])('describes "%s"', (line, reason) => {
        const error = transportError(new Error(`apiRequestContext.fetch: ${line}`), 'GET /x');
        expect(error.message).toStartWith('GET /x failed: ');
        expect(error.message).toContain(reason);
    });

    test('copies nothing from the original', () => {
        const original = new Error(
            'odd failure hidden-one\nCall log:\n  - authorization: Bearer hidden-two ECONNRESET',
        );
        const error = transportError(original, 'GET /x');
        expect(error.message).not.toContain('hidden');
        expect(error.message).toContain('unrecognised');
        expect(error.cause).toBeUndefined();
    });
});
