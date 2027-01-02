// The internal logger: the only place that writes to the process streams.

import { printable, withNewline } from './format.ts';
import { isLogLevel, LOG_LEVEL_ENV, LOG_LEVELS, PREFIX, PROCESS_SINK } from './settings.ts';
import type { ILoggerOptions, ILogSink, TLogLevel } from './settings.ts';

/**
 * A small levelled logger. `info` goes to standard output; every other level goes to standard
 * error.
 *
 * @remarks
 * Plain `info`, `error` and unscoped `warn` lines are written as given so that CLI output stays
 * unchanged, except that control characters are shown as escapes. `debug` lines, and `warn` lines from a scoped child, carry a
 * `[pw-booty-strap:<scope>]` prefix. Never pass credentials to a logger.
 *
 * @internal
 */
export class Logger {
    /** The level, used when this logger has no parent. */
    #currentLevel: TLogLevel;
    /** Where lines are written. */
    readonly #sink: ILogSink;
    /** The scope shown in prefixes, if any. */
    readonly #scope: string | undefined;
    /** The logger whose level this one follows, if any. */
    readonly #parent: Logger | undefined;

    /**
     * Creates a logger.
     *
     * @param options - The level and sink.
     * @param scope - The scope used in prefixes. Set by {@link Logger.child}.
     * @param parent - The logger whose level and sink a child follows. Set by {@link Logger.child}.
     */
    public constructor(options: ILoggerOptions = {}, scope?: string, parent?: Logger) {
        this.#sink = parent === undefined ? (options.sink ?? PROCESS_SINK) : parent.#sink;
        this.#scope = scope;
        this.#parent = parent;
        this.#currentLevel =
            parent === undefined
                ? (options.level ?? this.#levelFromEnvironment())
                : parent.#currentLevel;
    }

    /**
     * The current level. A child follows its parent.
     *
     * @returns The level.
     */
    public get level(): TLogLevel {
        return this.#parent?.level ?? this.#currentLevel;
    }

    /**
     * Changes the level, for example for `--verbose`.
     *
     * @param level - The new level.
     */
    public setLevel(level: TLogLevel): void {
        if (this.#parent === undefined) {
            this.#currentLevel = level;
        } else {
            this.#parent.setLevel(level);
        }
    }

    /**
     * Logs an error to standard error.
     *
     * @param message - The message.
     */
    public error(message: string): void {
        if (this.#enabled('error')) {
            this.#sink.err(withNewline(printable(message)));
        }
    }

    /**
     * Logs a warning to standard error.
     *
     * @param message - The message.
     */
    public warn(message: string): void {
        if (this.#enabled('warn')) {
            const line = this.#scope === undefined ? message : this.#prefixed(message);
            this.#sink.err(withNewline(printable(line)));
        }
    }

    /**
     * Logs ordinary CLI output to standard output.
     *
     * @param message - The message.
     */
    public info(message: string): void {
        if (this.#enabled('info')) {
            this.#sink.out(withNewline(printable(message)));
        }
    }

    /**
     * Logs diagnostic detail to standard error, with a prefix.
     *
     * @param message - The message. Must not contain credentials.
     */
    public debug(message: string): void {
        if (this.#enabled('debug')) {
            this.#sink.err(withNewline(printable(this.#prefixed(message))));
        }
    }

    /**
     * Creates a logger for one part of the code. It follows this logger's sink and level,
     * including later changes.
     *
     * @param scope - The scope shown in prefixes.
     * @returns The child logger.
     */
    public child(scope: string): Logger {
        return new Logger({}, scope, this);
    }

    /**
     * Reads the level from the environment, warning once about an invalid value.
     *
     * @returns The level to use.
     */
    #levelFromEnvironment(): TLogLevel {
        const value = process.env[LOG_LEVEL_ENV];
        if (value === undefined || value === '') {
            return 'info';
        }
        if (isLogLevel(value)) {
            return value;
        }
        this.#sink.err(
            `warning: ${LOG_LEVEL_ENV}=${JSON.stringify(value)} is not one of ${LOG_LEVELS.join(', ')}; using info.\n`,
        );
        return 'info';
    }

    /**
     * Checks whether a level is currently shown.
     *
     * @param level - The level of the message.
     * @returns `true` when it should be written.
     */
    #enabled(level: TLogLevel): boolean {
        return LOG_LEVELS.indexOf(level) <= LOG_LEVELS.indexOf(this.level);
    }

    /**
     * Adds the prefix.
     *
     * @param message - The message.
     * @returns The prefixed message.
     */
    #prefixed(message: string): string {
        const tag = this.#scope === undefined ? PREFIX : `${PREFIX}:${this.#scope}`;
        return `[${tag}] ${message}`;
    }
}
