/**
 * The internal logger. Import `LOGGER` from here and create scoped children with
 * `LOGGER.child('scope')`. `enableVerbose()` switches it to `debug` for `--verbose`.
 *
 * @packageDocumentation
 * @internal
 */

import { Logger } from './Logger.ts';

/**
 * The shared root logger. Create scoped children with `LOGGER.child('scope')`.
 *
 * @internal
 */
export const LOGGER = new Logger();

/**
 * Switches the shared logger to `debug`, for `--verbose`.
 *
 * @internal
 */
export function enableVerbose(): void {
    LOGGER.setLevel('debug');
}
