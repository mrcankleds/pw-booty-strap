// What ESLint needs in a project: its packages, and the rules of the config.

/**
 * How the ESLint config of a project is written.
 *
 * @internal
 */
export interface ILintSettings {
    /** The files to check, as a pattern that starts at the config's folder. */
    readonly files: string;
    /**
     * Whether a `tsconfig.json` gives ESLint the types of those files. A missing `await` is then found
     * by type, and otherwise by the names of Playwright's own methods.
     */
    readonly hasTypes: boolean;
}

/** The package with the Playwright rules, which is all that an ESLint config of the user's lacks. */
export const PLAYWRIGHT_RULES_PACKAGE = 'eslint-plugin-playwright';

/**
 * The packages that the ESLint config imports, and their version ranges.
 *
 * @internal
 */
export const LINT_PACKAGES = {
    eslint: '^10.17.0',
    [PLAYWRIGHT_RULES_PACKAGE]: '^2.12.3',
    'typescript-eslint': '^8.79.0',
} as const satisfies Readonly<Record<string, string>>;

/** The oldest ESLint with the `defineConfig` that the config imports. */
export const LOWEST_ESLINT = '9.22.0';

/** The TypeScript range of a new project. */
export const TYPESCRIPT_RANGE = '^7.1.2';

/**
 * The TypeScript that `typescript-eslint` works with. It does not accept version 7 yet. Once it does,
 * the second TypeScript goes.
 */
export const LINT_TYPESCRIPT_RANGE = '^6.0.3';

/** The name of TypeScript 7 in a project where ESLint needs version 6 to be `typescript`. */
export const NEW_TYPESCRIPT = 'typescript7';

/**
 * Runs TypeScript 7 beside version 6. It names the file, because both packages have a `tsc` command
 * and package managers do not agree on which one wins.
 */
const NEW_TSC = `node node_modules/${NEW_TYPESCRIPT}/bin/tsc`;

/**
 * Writes the command that checks the types of a project.
 *
 * @param isBeside - Whether TypeScript 7 is installed beside version 6.
 * @returns The command of the `typecheck` script.
 *
 * @internal
 */
export const typecheckCommand = (isBeside: boolean): string =>
    `${isBeside ? NEW_TSC : 'tsc'} --noEmit`;

/**
 * Writes the range that installs TypeScript 7 as {@link NEW_TYPESCRIPT}.
 *
 * @param range - The project's own range.
 * @returns The range, for `package.json` or an install command.
 *
 * @internal
 */
export const newTypescriptRange = (range: string): string => `npm:typescript@${range}`;

/**
 * The rules that find a missing `await` by name. One of the names is `clear`, which a `Map` has too, so
 * types are better where there are any.
 */
const AWAIT_BY_NAME = [
    "// Finds a missing `await` before Playwright's own methods.",
    "'playwright/missing-playwright-await': ['error', { includePageLocatorMethods: true }],",
] as const;

/** The changes to the recommended Playwright rules. */
const PLAYWRIGHT_CHANGES = [
    '// `expectVisible` and the like are assertions too.',
    "'playwright/expect-expect': [",
    "  'warn',",
    "  { assertFunctionPatterns: ['(^|\\\\.)expect[A-Z]\\\\w*$'] },",
    '],',
    '// Layout is for a formatter.',
    "'playwright/consistent-spacing-between-blocks': 'off',",
] as const;

/**
 * Writes the settings of the generated ESLint config that follow its `extends`.
 *
 * @param settings - How the config is written.
 * @returns The lines, indented for the template.
 *
 * @internal
 */
export function lintRuleLines(settings: ILintSettings): readonly string[] {
    const start = settings.hasTypes
        ? [
              '// Your tsconfig.json has to include the files.',
              'languageOptions: { parserOptions: { projectService: true } },',
          ]
        : [];
    const own = settings.hasTypes
        ? ['// Finds a missing `await`.', "'@typescript-eslint/no-floating-promises': 'error',"]
        : [...AWAIT_BY_NAME, "'@typescript-eslint/no-require-imports': 'off',"];
    return [
        ...start,
        'rules: {',
        ...[...own, ...PLAYWRIGHT_CHANGES].map((line) => `  ${line}`),
        '},',
    ].map((line) => `    ${line}`);
}

/**
 * Writes what to add to an ESLint config that the project already has.
 *
 * @param files - The files to check, as a pattern that starts at the config's folder.
 * @param isCommonJs - Whether the config uses `require`.
 * @returns The lines to print.
 *
 * @internal
 */
export function playwrightConfigLines(files: string, isCommonJs: boolean): readonly string[] {
    return [
        isCommonJs
            ? `const playwright = require('${PLAYWRIGHT_RULES_PACKAGE}');`
            : `import playwright from '${PLAYWRIGHT_RULES_PACKAGE}';`,
        '',
        '{',
        "  ...playwright.configs['flat/recommended'],",
        `  files: ['${files}'],`,
        '  rules: {',
        "    ...playwright.configs['flat/recommended'].rules,",
        ...[...AWAIT_BY_NAME, ...PLAYWRIGHT_CHANGES].map((line) => `    ${line}`),
        '  },',
        '},',
    ].map((line) => (line === '' ? '' : `  ${line}`));
}
