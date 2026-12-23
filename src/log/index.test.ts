import { afterEach, describe, expect, test } from 'bun:test';
import { enableVerbose, LOGGER } from './index.ts';

const ORIGINAL = LOGGER.level;
afterEach(() => {
    LOGGER.setLevel(ORIGINAL);
});

describe('shared logger', () => {
    test('enableVerbose switches it to debug', () => {
        enableVerbose();
        expect(LOGGER.level).toBe('debug');
    });
});
