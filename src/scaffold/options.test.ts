import { afterEach, describe, expect, test } from 'bun:test';
import { OptionsError, resolveOptions } from './options.ts';

describe('resolveOptions', () => {
    const originalAgent = process.env['npm_config_user_agent'];

    // Restore the real environment so that tests cannot leak into each other.
    afterEach(() => {
        if (originalAgent === undefined) {
            delete process.env['npm_config_user_agent'];
        } else {
            process.env['npm_config_user_agent'] = originalAgent;
        }
    });

    /** Resolves the package manager with the given user agent, or none set when `undefined`. */
    const detect = (agent: string | undefined, explicit?: string): string => {
        if (agent === undefined) {
            delete process.env['npm_config_user_agent'];
        } else {
            process.env['npm_config_user_agent'] = agent;
        }
        return resolveOptions({ targetDir: 'x', packageManager: explicit }).packageManager;
    };

    test('applies defaults', () => {
        delete process.env['npm_config_user_agent'];
        const options = resolveOptions({ targetDir: 'x' });
        expect(options.browsers).toEqual(['chromium']);
        expect(options.packageManager).toBe('npm');
    });

    test('detects the package manager from the user agent', () => {
        expect(detect('pnpm/9.0.0 npm/? node/v22.0.0 darwin arm64')).toBe('pnpm');
        expect(detect('yarn/1.22.22 npm/? node/v22.0.0 darwin arm64')).toBe('yarn');
        expect(detect('bun/1.2.0 npm/? node/v22.0.0 darwin arm64')).toBe('bun');
        expect(detect('npm/10.0.0 node/v22.0.0 darwin arm64')).toBe('npm');
    });

    test('falls back to npm for an unknown or missing user agent', () => {
        expect(detect('deno/2.0.0 npm/?')).toBe('npm');
        expect(detect('')).toBe('npm');
        expect(detect(undefined)).toBe('npm');
    });

    test('prefers an explicit package manager over the user agent', () => {
        expect(detect('pnpm/9.0.0 npm/?', 'yarn')).toBe('yarn');
    });

    test('parses and de-duplicates browsers', () => {
        const options = resolveOptions({ targetDir: 'x', browsers: 'firefox, webkit,firefox' });
        expect(options.browsers).toEqual(['firefox', 'webkit']);
    });

    test('rejects an unknown browser', () => {
        expect(() => resolveOptions({ targetDir: 'x', browsers: 'edge' })).toThrow(OptionsError);
    });

    test('rejects an unknown package manager', () => {
        expect(() => resolveOptions({ targetDir: 'x', packageManager: 'pip' })).toThrow(
            OptionsError,
        );
    });

    test('rejects an empty browser list', () => {
        expect(() => resolveOptions({ targetDir: 'x', browsers: ' , ' })).toThrow(OptionsError);
    });
});

describe('resolveOptions layers', () => {
    test.each(['pom', 'auth', 'api'] as const)('%s defaults to false and accepts true', (layer) => {
        expect(resolveOptions({ targetDir: 'x' })[layer]).toBe(false);
        expect(resolveOptions({ targetDir: 'x', [layer]: true })[layer]).toBe(true);
    });
});
