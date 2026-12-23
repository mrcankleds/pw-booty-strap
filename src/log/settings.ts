/**
 * Log levels from quietest to noisiest. A message is shown when its level is at or below the
 * logger's level.
 *
 * @internal
 */
export const LOG_LEVELS = ['silent', 'error', 'warn', 'info', 'debug'] as const;

/**
 * The environment variable that sets the default log level.
 *
 * @internal
 */
export const LOG_LEVEL_ENV = 'PW_BOOTY_STRAP_LOG';

/**
 * The prefix of scoped lines, without the scope.
 *
 * @internal
 */
export const PREFIX = 'pw-booty-strap';

/**
 * The sink that writes to the real process streams.
 *
 * @internal
 */
export const PROCESS_SINK: ILogSink = {
    out: (line) => process.stdout.write(line),
    err: (line) => process.stderr.write(line),
};

/**
 * One of {@link LOG_LEVELS}.
 *
 * @internal
 */
export type TLogLevel = (typeof LOG_LEVELS)[number];

/**
 * Where log lines go. Injectable so that tests can capture output.
 *
 * @internal
 */
export interface ILogSink {
    /** Writes text to the standard output stream. */
    out: (line: string) => void;
    /** Writes text to the standard error stream. */
    err: (line: string) => void;
}

/**
 * Options for `Logger`.
 *
 * @internal
 */
export interface ILoggerOptions {
    /** The level to use. Defaults to the environment variable, otherwise `info`. */
    readonly level?: TLogLevel;
    /** The destination. Defaults to the process streams. */
    readonly sink?: ILogSink;
}

/**
 * Checks whether a value is a log level.
 *
 * @param value - The value to test.
 * @returns `true` when it is one of {@link LOG_LEVELS}.
 *
 * @internal
 */
export function isLogLevel(value: unknown): value is TLogLevel {
    return LOG_LEVELS.some((level) => level === value);
}
