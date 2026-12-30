// Finds mistakes in your tests, such as a missing `await`. This file is yours to change. The rules:
// https://typescript-eslint.io/rules and https://github.com/mskelton/eslint-plugin-playwright#rules
import { defineConfig, globalIgnores } from 'eslint/config';
import playwright from 'eslint-plugin-playwright';
import tseslint from 'typescript-eslint';

export default defineConfig(
  // Files that are generated for you.
  globalIgnores(['**/generated/', '**/api/clean-up.ts']),
  {
    files: ['{{lintFiles}}'],
    extends: [tseslint.configs.recommended, playwright.configs['flat/recommended']],
{{lintRules}}
  },
);
