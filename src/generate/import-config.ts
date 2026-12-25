// Imports a Playwright config with Node alone. Playwright compiles the config itself, which allows
// a few things that Node does not. The hooks below cover those that ordinary configs rely on:
// importing `./env.ts` as `./env.js` or `./env`, ES module syntax in a project that is not
// `"type": "module"`, and `__dirname`, `__filename` and `require` beside that syntax.
//
// Choice: hooks around a native `import()`, instead of Playwright's own loader, which is private.

import { existsSync, readFileSync } from 'node:fs';
import nodeModule, { type LoadHookSync, type ResolveHookSync } from 'node:module';

/** A line that starts an `import` or `export` statement, and so makes a file an ES module. */
const MODULE_SYNTAX = /^\s*(?:import\s*(?:[\w{*]|["'])|export\s)/mu;

/** What CommonJS files can use, and how an ES module gets the same. */
const COMMONJS_VARIABLES = {
    __filename: 'import.meta.filename',
    __dirname: 'import.meta.dirname',
    require: "process.getBuiltinModule('node:module').createRequire(import.meta.url)",
} as const;

/**
 * Whether a module has a variable of its own with some name: declared, taken out of an object, or
 * imported, but not imported under another name.
 *
 * @param source - The module's source.
 * @param name - The name.
 * @returns `true` when declaring it again would be an error.
 */
function declares(source: string, name: string): boolean {
    return [
        String.raw`\b(?:const|let|var|function)\s+${name}\b`,
        String.raw`\b(?:const|let|var)\s*\{[^{}=]*\b${name}\b(?!\s*:)[^{}=]*\}\s*=`,
        String.raw`^\s*import\s[^'"();=]*\b${name}\b(?!\s+as\b)[^'"();=]*\sfrom\b`,
    ].some((pattern) => new RegExp(pattern, 'mu').test(source));
}

/**
 * Declares the CommonJS variables that an ES module uses and does not declare itself.
 *
 * @param source - The module's source.
 * @returns Declarations to put before it, on the same line, so that line numbers stay right.
 */
function commonJsVariables(source: string): string {
    return Object.entries(COMMONJS_VARIABLES)
        .filter(
            ([name]) =>
                new RegExp(String.raw`\b${name}\b`, 'u').test(source) && !declares(source, name),
        )
        .map(([name, value]) => `const ${name} = ${value};`)
        .join('');
}

/**
 * Finds the file behind a relative import that Node cannot resolve as written.
 *
 * @param specifier - What the importing file wrote.
 * @param context - Where it was imported from.
 * @param next - Node's own resolution.
 * @returns The resolved module.
 * @throws What Node threw, when no such file exists either.
 */
const resolveLikePlaywright: ResolveHookSync = (specifier, context, next) => {
    try {
        return next(specifier, context);
    } catch (error: unknown) {
        const { parentURL } = context;
        if (parentURL === undefined || !/^\.{1,2}(?:\/|$)/u.test(specifier)) {
            throw error;
        }
        const found = [
            specifier.replace(/\.([cm]?)js$/u, '.$1ts'),
            ...['.ts', '.js', '/index.ts', '/index.js'].map((ending) => `${specifier}${ending}`),
        ]
            .filter((candidate) => candidate !== specifier)
            .map((candidate) => new URL(candidate, parentURL))
            .find((url) => existsSync(url));
        if (found === undefined) {
            throw error;
        }
        return next(found.href, context);
    }
};

/**
 * Loads a project file that has ES module syntax as an ES module, whatever `package.json` says.
 *
 * @param url - The file's URL.
 * @param context - Node's idea of its format.
 * @param next - Node's own loading, which every other file gets.
 * @returns The module's source and format.
 */
const loadLikePlaywright: LoadHookSync = (url, context, next) => {
    const isProjectFile = /^file:.*\.[jt]s$/u.test(url) && !url.includes('/node_modules/');
    const source = isProjectFile ? readFileSync(new URL(url), 'utf8') : '';
    return MODULE_SYNTAX.test(source)
        ? {
              format: url.endsWith('.ts') ? 'module-typescript' : 'module',
              source: `${commonJsVariables(source)}${source}`,
              shortCircuit: true,
          }
        : next(url, context);
};

/**
 * Imports a Playwright config file.
 *
 * @param url - The file's URL.
 * @returns The module.
 * @throws Whatever loading or running the file throws.
 *
 * @internal
 */
export async function importConfig(url: string): Promise<unknown> {
    // Bun loads everything that Playwright does, and has no such hooks.
    if ('bun' in process.versions) {
        return import(url);
    }
    const hooks = nodeModule.registerHooks({
        resolve: resolveLikePlaywright,
        load: loadLikePlaywright,
    });
    try {
        return await import(url);
    } finally {
        hooks.deregister();
    }
}
