import { expect, test } from 'bun:test';
import path from 'node:path';
import { compilerOptions, PACKAGE_ROOT } from './compiler-options.ts';

test('reads the settings of this package', () => {
    expect(compilerOptions()).toMatchObject({ strict: true, noUncheckedIndexedAccess: true });
});

test('names a file that is not there', () => {
    expect(() => compilerOptions(path.join(PACKAGE_ROOT, 'no-such-file.json'))).toThrow(
        'no-such-file.json',
    );
});
