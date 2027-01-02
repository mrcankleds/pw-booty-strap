import { fileURLToPath, URL } from 'node:url';
import eslint from '@eslint/js';
import jest from 'eslint-plugin-jest';
import jsdoc from 'eslint-plugin-jsdoc';
import playwright from 'eslint-plugin-playwright';
import tsdoc from 'eslint-plugin-tsdoc';
import tseslint from 'typescript-eslint';

const root = fileURLToPath(new URL('../..', import.meta.url));

/** How everything is named: `I` for interfaces, `T` for type aliases, and the casing of the rest. */
const NAMING = [
    // Functions, including arrow functions held in a constant, are camelCase.
    { selector: 'function', format: ['camelCase'] },
    { selector: 'variable', types: ['function'], format: ['camelCase'] },
    // Module-level constants are UPPER_SNAKE_CASE; locals stay camelCase.
    { selector: 'variable', modifiers: ['const', 'global'], format: ['UPPER_CASE'] },
    { selector: 'variable', format: ['camelCase'], leadingUnderscore: 'allow' },
    { selector: 'parameter', format: ['camelCase'], leadingUnderscore: 'allow' },
    {
        selector: 'classProperty',
        modifiers: ['static', 'readonly'],
        format: ['UPPER_CASE'],
    },
    { selector: 'classProperty', format: ['camelCase'] },
    { selector: 'classMethod', format: ['camelCase'] },
    { selector: 'class', format: ['PascalCase'] },
    { selector: 'enum', format: ['PascalCase'] },
    { selector: 'typeParameter', format: ['PascalCase'] },
    { selector: 'interface', format: ['PascalCase'], prefix: ['I'] },
    { selector: 'typeAlias', format: ['PascalCase'], prefix: ['T'] },
];

/**
 * The same rules for files linted without type information. A constant that holds a function cannot
 * be told apart there, so constants may use either casing.
 */
const UNTYPED_NAMING = [
    ...NAMING.filter((rule) => rule.selector !== 'variable'),
    { selector: 'variable', format: ['camelCase', 'UPPER_CASE'], leadingUnderscore: 'allow' },
];

/** One way to write a private member. Constructors have no other form than `private`. */
const PRIVATE_KEYWORD = {
    selector:
        ":matches(PropertyDefinition, MethodDefinition[kind!='constructor'], TSParameterProperty)[accessibility='private']",
    message: 'Write a private member as #name.',
};

/** What a test may not assume, because it differs between operating systems. */
const OS_NEUTRAL_TESTS = [
    {
        selector:
            "CallExpression[callee.name='expect'] > MemberExpression[property.name='signalCode']",
        message: 'Windows reports no signal. Check that the exit code is not 0 instead.',
    },
    {
        selector:
            "CallExpression[callee.object.name='process'][callee.property.name='kill'] > UnaryExpression[operator='-']",
        message: 'Windows has no process groups. Use taskkill there.',
    },
    {
        selector:
            "CallExpression[callee.property.name=/^to(Strict)?Equal$/][arguments.0.elements.length>1] > MemberExpression > CallExpression[callee.name='expect'] > AwaitExpression > CallExpression[callee.name='readdir']",
        message: 'The order of a folder differs between systems. Sort the names first.',
    },
    {
        selector:
            "CallExpression[callee.object.callee.name='expect'][callee.object.arguments.0.property.name=/^(written|deleted)$/] > :matches(Literal, ArrayExpression > Literal)[value=/\\u002F/]",
        message: 'These paths have backslashes on Windows. Build the expected path with join().',
    },
    {
        selector: 'Literal[value=/^(Wrote|Deleted) [^\\n]*\\n *[^\\n]*\\u002F/]',
        message: 'Printed paths have backslashes on Windows. Build the expected path with join().',
    },
    {
        selector: "Literal[value=/^cd '/]",
        message: 'Windows quotes differently. Use shellQuote().',
    },
    {
        selector:
            "CallExpression[callee.name=/^rm(Sync)?$/] > ObjectExpression > Property[key.name='recursive']",
        message: 'Windows can keep files locked for a moment. Use removeFolder(), which retries.',
    },
];

export default tseslint.config(
    {
        ignores: [
            '**/node_modules/**',
            '**/dist/**',
            // Local scratch space (logs and tool caches).
            '.cache/**',
            'tests/api/.generated/**',
            'examples/tests/api/*.ts',
            'examples/tests/api/*/index.ts',
            'examples/tests/api/*/schema.ts',
            'examples/tests/api/*/generated/**',
            'examples/tests/generated/**',
            'coverage/**',
            'tools/docs/docs/api/**',
            'tools/docs/build/**',
            'tools/docs/.docusaurus/**',
            // Templates hold {{placeholders}} or are copied as they are; only the specs are linted
            // (see the Playwright block below).
            'templates/base/playwright.config.ts',
            'templates/api/**',
            'templates/lint/**',
            'templates/pom/tests/pages/**',
        ],
    },
    {
        // Stale `eslint-disable` comments and inline configs are errors, not silent noise.
        linterOptions: {
            reportUnusedDisableDirectives: 'error',
            reportUnusedInlineConfigs: 'error',
        },
    },
    eslint.configs.recommended,
    tseslint.configs.strictTypeChecked,
    tseslint.configs.stylisticTypeChecked,
    {
        // Stricter than the presets: correctness and consistency rules they leave off.
        rules: {
            // Functions with more than 10 independent paths are split into named steps.
            complexity: ['error', 10],
            // Advisory only: the editor flags files over 600 lines, but `bun run lint` turns this
            // off so that it never fails the build.
            'max-lines': ['warn', { max: 600 }],
            'array-callback-return': 'error',
            curly: ['error', 'all'],
            'default-case-last': 'error',
            // `x == null` stays allowed: it is the idiom for "null or undefined".
            eqeqeq: ['error', 'always', { null: 'ignore' }],
            'no-implicit-coercion': 'error',
            'no-param-reassign': 'error',
            'no-promise-executor-return': 'error',
            'no-return-assign': 'error',
            'no-self-compare': 'error',
            'no-template-curly-in-string': 'error',
            'no-unmodified-loop-condition': 'error',
            'no-unreachable-loop': 'error',
            'no-useless-concat': 'error',
            'no-useless-rename': 'error',
            'no-var': 'error',
            'object-shorthand': 'error',
            'prefer-const': 'error',
            'prefer-template': 'error',
            '@typescript-eslint/consistent-type-exports': 'error',
            '@typescript-eslint/explicit-module-boundary-types': 'error',
            '@typescript-eslint/method-signature-style': 'error',
            '@typescript-eslint/no-import-type-side-effects': 'error',
            '@typescript-eslint/no-shadow': 'error',
            '@typescript-eslint/no-useless-empty-export': 'error',
            '@typescript-eslint/prefer-readonly': 'error',
            '@typescript-eslint/promise-function-async': 'error',
            '@typescript-eslint/require-array-sort-compare': 'error',
            '@typescript-eslint/strict-boolean-expressions': 'error',
            '@typescript-eslint/switch-exhaustiveness-check': [
                'error',
                { considerDefaultExhaustiveForUnions: true },
            ],
        },
    },
    {
        languageOptions: {
            parserOptions: {
                // typescript-eslint runs on the lint workspace's own TypeScript 6 copy; see README.
                projectService: { allowDefaultProject: ['*.config.mjs', 'tools/lint/*.mjs'] },
                tsconfigRootDir: root,
            },
        },
        plugins: { tsdoc },
        rules: {
            'tsdoc/syntax': 'error',
            '@typescript-eslint/naming-convention': ['error', ...NAMING],
            '@typescript-eslint/consistent-type-imports': 'error',
            '@typescript-eslint/no-floating-promises': 'error',
            '@typescript-eslint/no-misused-promises': 'error',
            '@typescript-eslint/restrict-template-expressions': ['error', { allowNumber: true }],
            'no-console': 'error',
            // All output goes through the logger in src/log, so that levels and --verbose apply.
            'no-restricted-syntax': [
                'error',
                {
                    selector:
                        "MemberExpression[property.name='write'][object.object.name='process'][object.property.name=/^(stdout|stderr)$/]",
                    message: 'Write through the logger (src/log) instead of process.stdout/stderr.',
                },
                PRIVATE_KEYWORD,
            ],
        },
    },
    {
        // The logger is the one place that writes to the process streams. Tests and scripts
        // outside src/ (e2e runners, fixture generators, child-process helpers) are standalone
        // programs with no logger to use, so they may write directly.
        files: [
            'src/log/settings.ts',
            'src/**/*.test.ts',
            'tests/**/*.ts',
            'examples/**/*.ts',
            'tools/docs/site/serve.ts',
        ],
        rules: { 'no-restricted-syntax': 'off' },
    },
    {
        // CI also runs on Linux and Windows. Each of these passed on macOS and failed there.
        files: ['src/**/*.test.ts', 'tests/**/*.ts'],
        rules: { 'no-restricted-syntax': ['error', ...OS_NEUTRAL_TESTS, PRIVATE_KEYWORD] },
    },
    {
        // Bun unit tests use the jest-compatible API, which eslint-plugin-jest understands.
        files: ['src/**/*.test.ts'],
        extends: [jest.configs['flat/recommended']],
        settings: { jest: { version: 29 } },
        rules: {
            'jest/no-focused-tests': 'error',
            'jest/no-disabled-tests': 'error',
            'jest/no-identical-title': 'error',
            'jest/valid-expect': 'error',
            'jest/expect-expect': 'error',
        },
    },
    {
        // Playwright specs, including the ones that templates generate into new projects.
        files: ['tests/**/*.spec.ts', 'templates/**/*.spec.ts', 'examples/**/*.spec.ts'],
        extends: [playwright.configs['flat/recommended']],
        rules: {
            'playwright/no-focused-test': 'error',
            'playwright/no-skipped-test': 'error',
            'playwright/missing-playwright-await': 'error',
            'playwright/no-wait-for-timeout': 'error',
            // The page-object helpers (expectVisible, expectText, ...) wrap web-first assertions.
            'playwright/expect-expect': [
                'error',
                { assertFunctionPatterns: ['(^|\\.)expect[A-Z]\\w*$'] },
            ],
        },
    },
    {
        // The Docusaurus site has its own tsconfig (TypeScript 6, see tools/docs/README.md) that the
        // root lint project does not load, so these files are linted without type information.
        files: ['tools/docs/*.ts', 'tools/docs/site/*.ts', 'tools/docs/src/**/*.ts'],
        extends: [tseslint.configs.disableTypeChecked],
        rules: { '@typescript-eslint/naming-convention': ['error', ...UNTYPED_NAMING] },
    },
    {
        // React components (Docusaurus pages) are PascalCase by convention.
        files: ['tools/docs/src/**/*.tsx'],
        rules: {
            '@typescript-eslint/naming-convention': [
                'error',
                ...NAMING.filter((rule) => rule.selector !== 'function'),
                { selector: 'function', format: ['camelCase', 'PascalCase'] },
            ],
        },
    },
    {
        // Templates are not part of any tsconfig project, so they cannot be type-checked.
        files: ['templates/**/*.ts'],
        extends: [tseslint.configs.disableTypeChecked],
        rules: { '@typescript-eslint/naming-convention': ['error', ...UNTYPED_NAMING] },
    },
    {
        // Every declaration in the library source (not its tests) needs a doc comment.
        // Comment syntax is checked separately by tsdoc/syntax above.
        files: ['src/**/*.ts'],
        ignores: ['src/**/*.test.ts'],
        plugins: { jsdoc },
        rules: {
            // A summary on everything, and every parameter and return value described.
            'jsdoc/require-description': 'error',
            'jsdoc/require-param': 'error',
            'jsdoc/require-param-description': 'error',
            'jsdoc/require-returns': 'error',
            'jsdoc/require-returns-description': 'error',
            'jsdoc/require-jsdoc': [
                'error',
                {
                    publicOnly: false,
                    require: {
                        FunctionDeclaration: true,
                        ClassDeclaration: true,
                        MethodDefinition: true,
                        ArrowFunctionExpression: false,
                        FunctionExpression: false,
                    },
                    contexts: [
                        'TSInterfaceDeclaration',
                        'TSTypeAliasDeclaration',
                        'TSInterfaceBody > TSPropertySignature',
                        'PropertyDefinition',
                        'Program > VariableDeclaration',
                        "ExportNamedDeclaration[declaration.type='VariableDeclaration']",
                    ],
                },
            ],
        },
    },
    {
        files: ['**/*.mjs'],
        extends: [tseslint.configs.disableTypeChecked],
        // Plain JavaScript has no type annotations to require.
        rules: { '@typescript-eslint/explicit-module-boundary-types': 'off' },
    },
);
