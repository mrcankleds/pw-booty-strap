import { describe, expect, test } from 'bun:test';
import { detectSpecVersion } from './detect-version.ts';

const INFO = { title: 'T', version: '1' };

describe('detectSpecVersion', () => {
    test('recognises Swagger 2.0, OpenAPI 3.0.x and 3.1.x, and reads 3.2.x as 3.1', () => {
        expect(detectSpecVersion({ swagger: '2.0', info: INFO, paths: {} })).toBe('2.0');
        expect(detectSpecVersion({ openapi: '3.0.3', info: INFO, paths: {} })).toBe('3.0');
        expect(detectSpecVersion({ openapi: '3.1.0', info: INFO, paths: {} })).toBe('3.1');
        expect(detectSpecVersion({ openapi: '3.2.0', info: INFO, paths: {} })).toBe('3.1');
    });

    test('rejects AsyncAPI with an explanation', () => {
        expect(() => detectSpecVersion({ asyncapi: '2.6.0', info: INFO, paths: {} })).toThrow(
            /AsyncAPI is not supported/u,
        );
    });

    test('rejects unsupported versions', () => {
        expect(() => detectSpecVersion({ swagger: '1.2', info: INFO, paths: {} })).toThrow(
            /Unsupported Swagger version "1.2"/u,
        );
        expect(() => detectSpecVersion({ openapi: '3.3.0', info: INFO, paths: {} })).toThrow(
            /Unsupported OpenAPI version 3.3.0.*Set your framework to write one of these/u,
        );
        expect(() => detectSpecVersion({ openapi: '4.0.0', info: INFO, paths: {} })).toThrow(
            /Unsupported OpenAPI version 4.0.0\. Supported: 2.0, 3.0.x, 3.1.x and 3.2.x\.$/u,
        );
    });

    test('rejects documents without a version marker, and non-objects', () => {
        expect(() => detectSpecVersion({ info: INFO, paths: {} })).toThrow(/neither/u);
        expect(() => detectSpecVersion(null)).toThrow(/not an object/u);
        expect(() => detectSpecVersion([])).toThrow(/not an object/u);
    });

    test('rejects documents that lack info or paths', () => {
        expect(() => detectSpecVersion({ openapi: '3.0.0', info: INFO })).toThrow(/malformed/u);
        expect(() => detectSpecVersion({ openapi: '3.0.0', paths: {} })).toThrow(/info/u);
    });
});
