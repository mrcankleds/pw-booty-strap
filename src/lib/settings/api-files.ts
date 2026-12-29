// The generated API files that `defineConfig`, the generator and the `clean-up` command must agree on.

/**
 * The environment variable by which the `clean-up` command tells `defineConfig` and the fixtures what
 * to do: `remove` deletes what earlier runs left behind, and `list` only lists it.
 *
 * @internal
 */
export const CLEAN_UP_ENV = 'PW_BOOTY_STRAP_CLEAN_UP';

/**
 * The generated file that the `clean-up` command runs, inside the folder of the generated files.
 *
 * @internal
 */
export const CLEAN_UP_FILE = 'clean-up.ts';

/**
 * The file, beside an API's generated client, in which users give generated tests their own values.
 *
 * @internal
 */
export const TEST_DATA_FILE = 'test-data.ts';

/**
 * Where generated API tests go, inside the folder of the tests.
 *
 * @internal
 */
export const GENERATED_TESTS = 'generated/api';

/**
 * Where generated files go when `apiOptions.output` is not set.
 *
 * @internal
 */
export const DEFAULT_API_OUTPUT = 'tests/api';
