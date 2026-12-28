// The limits on one schema load, and the budget that tracks the bytes and time it has used.

/**
 * The largest schema document, in bytes, that is read from disk or the network.
 *
 * @public
 */
export const MAX_DOCUMENT_BYTES = 32 * 1024 * 1024;

/**
 * The most documents (the root and everything it references) that one schema may pull in.
 *
 * @public
 */
export const MAX_DOCUMENTS = 200;

/**
 * How long to wait for one network request before giving up.
 *
 * @public
 */
export const REQUEST_TIMEOUT_MS = 30_000;

/**
 * The most bytes that all the documents of one schema may add up to.
 *
 * @public
 */
export const MAX_TOTAL_BYTES = 64 * 1024 * 1024;

/**
 * How long loading one schema, with every document it references, may take in total.
 *
 * @public
 */
export const TOTAL_TIMEOUT_MS = 120_000;

/**
 * The limits that apply while one schema is loaded.
 *
 * @public
 */
export interface IBundleLimits {
    /** The largest single document, in bytes. */
    readonly documentBytes: number;
    /** The most bytes that all documents may add up to. */
    readonly totalBytes: number;
    /** The most documents, counting the root. */
    readonly documents: number;
    /** How long one network request may take, in milliseconds. */
    readonly requestTimeoutMs: number;
    /** How long the whole load may take, in milliseconds. */
    readonly totalTimeoutMs: number;
}

/**
 * The limits used when none are given.
 *
 * @public
 */
export const DEFAULT_BUNDLE_LIMITS: IBundleLimits = {
    documentBytes: MAX_DOCUMENT_BYTES,
    totalBytes: MAX_TOTAL_BYTES,
    documents: MAX_DOCUMENTS,
    requestTimeoutMs: REQUEST_TIMEOUT_MS,
    totalTimeoutMs: TOTAL_TIMEOUT_MS,
};

/**
 * What to send with each download, for a schema that only some people may read.
 *
 * @internal
 */
export interface ISchemaCredential {
    /** The name of the identity that downloads the schema, for messages. */
    readonly identity: string;
    /** The header that the credential goes in. */
    readonly header: string;
    /**
     * Gets the header's value.
     *
     * @param rejected - A value that the server refused, to renew.
     * @returns The value.
     */
    readonly read: (rejected?: string) => Promise<string>;
}

/**
 * Options for {@link bundleFile} and {@link bundleUrl}.
 *
 * @public
 */
export interface IBundleOptions {
    /** Limits to tighten or relax; the rest come from {@link DEFAULT_BUNDLE_LIMITS}. */
    readonly limits?: Partial<IBundleLimits> | undefined;
    /** Cancels the load. A cancelled load never falls back to a snapshot. */
    readonly signal?: AbortSignal | undefined;
    /** Who downloads the schema. It is sent to the origin of the schema's URL only. */
    readonly credential?: ISchemaCredential | undefined;
    /** Receives a warning for what is missing: references that point at nothing, and YAML merge keys. */
    readonly warn?: ((message: string) => void) | undefined;
}

/**
 * Tracks the bytes and time that one schema load has used, across all of its documents.
 *
 * @internal
 */
export class LoadBudget {
    /** The limits in force. */
    public readonly limits: IBundleLimits;
    /** Aborts when the whole load runs out of time or the caller cancels it. */
    public readonly signal: AbortSignal;
    /** The caller's signal, to tell a cancellation from a timeout. */
    readonly #caller: AbortSignal | undefined;
    /** The bytes read so far. */
    #bytes = 0;

    /**
     * Starts the clock for one load.
     *
     * @param options - Limits and cancellation.
     */
    public constructor(options: IBundleOptions) {
        this.limits = { ...DEFAULT_BUNDLE_LIMITS, ...options.limits };
        this.#caller = options.signal;
        const deadline = AbortSignal.timeout(this.limits.totalTimeoutMs);
        this.signal =
            options.signal === undefined ? deadline : AbortSignal.any([deadline, options.signal]);
    }

    /**
     * A signal for one request: it aborts on the request timeout or when the whole load ends.
     *
     * @returns The request signal.
     */
    public request(): AbortSignal {
        return AbortSignal.any([AbortSignal.timeout(this.limits.requestTimeoutMs), this.signal]);
    }

    /**
     * Throws when the load was cancelled or ran out of time.
     *
     * @param label - The schema, for the message.
     * @throws An `Error` that says which of the two happened.
     */
    public check(label: string): void {
        if (this.#caller?.aborted === true) {
            throw new Error(`Loading ${label} was cancelled.`, { cause: this.#caller.reason });
        }
        if (this.signal.aborted) {
            throw new Error(
                `Loading ${label} took longer than the ${String(this.limits.totalTimeoutMs)} ms limit for a whole schema.`,
            );
        }
    }

    /**
     * Counts bytes against the total.
     *
     * @param bytes - The bytes just read.
     * @param label - The document, for the message.
     * @throws An `Error` when the total goes over {@link IBundleLimits.totalBytes}.
     */
    public charge(bytes: number, label: string): void {
        this.#bytes += bytes;
        if (this.#bytes > this.limits.totalBytes) {
            throw new Error(
                `${label} takes the schema over the ${String(this.limits.totalBytes)} byte limit for all of its documents together.`,
            );
        }
    }
}
