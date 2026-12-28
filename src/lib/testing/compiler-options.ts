// The compiler settings of this project, for tests that ask TypeScript about its code.

import path from 'node:path';
import ts from 'typescript6';

/** The folder of this package. */
export const PACKAGE_ROOT = path.resolve(import.meta.dir, '../../..');

/**
 * Reads compiler settings.
 *
 * @param file - The file with the settings. Defaults to the `tsconfig.json` of this package.
 * @returns The settings.
 * @throws An `Error` when the file cannot be read.
 */
export function compilerOptions(
    file = path.join(PACKAGE_ROOT, 'tsconfig.json'),
): ts.CompilerOptions {
    const read: { config?: unknown; error?: ts.Diagnostic } = ts.readConfigFile(file, (name) =>
        ts.sys.readFile(name),
    );
    if (read.error !== undefined) {
        throw new Error(ts.flattenDiagnosticMessageText(read.error.messageText, '\n'));
    }
    return ts.parseJsonConfigFileContent(read.config, ts.sys, path.dirname(file)).options;
}
