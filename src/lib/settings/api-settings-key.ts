/**
 * Where `defineConfig` keeps `api` and `apiOptions` on the Playwright config that it returns.
 *
 * @remarks
 * A registered symbol, because the config file may load another copy of this package than the
 * command that reads it.
 *
 * @internal
 */
export const API_SETTINGS_KEY = Symbol.for('pw-booty-strap.api-settings');
