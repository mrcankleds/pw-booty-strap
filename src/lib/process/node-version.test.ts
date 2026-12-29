import { describe, expect, test } from 'bun:test';
import { MINIMUM_NODE_VERSION } from './node-version.ts';

describe('minimum Node version', () => {
    test('matches engines.node in package.json', async () => {
        const manifest: unknown = await Bun.file(
            new URL('../../../package.json', import.meta.url),
        ).json();
        const engines =
            typeof manifest === 'object' && manifest !== null && 'engines' in manifest
                ? manifest.engines
                : undefined;
        const node =
            typeof engines === 'object' && engines !== null && 'node' in engines
                ? engines.node
                : undefined;
        expect(node).toBe(`>=${MINIMUM_NODE_VERSION}`);
    });

    test('is displayed as major.minor', () => {
        expect(MINIMUM_NODE_VERSION).toBe('22.18');
    });
});
