// Retries file operations that Windows refuses for a moment while another process has the file open.

import { isRecord } from '../values/index.ts';

/** The codes that Windows reports for a file that is open elsewhere or still being deleted. */
const TRANSIENT_CODES: ReadonlySet<unknown> = new Set(['EACCES', 'EBUSY', 'EPERM']);

/** The waits between attempts, in milliseconds. A lasting failure surfaces in under a second. */
const RETRY_DELAYS = [10, 20, 50, 100, 200, 400] as const;

/**
 * Runs a file operation, repeating it for a moment when Windows says that the file is in use.
 *
 * @remarks
 * Windows refuses to replace, delete or recreate a file while another process, such as a parallel
 * worker or a virus scanner, has it open. Other systems allow it, so there the operation runs once
 * and a permission error is reported straight away.
 *
 * @param operation - The operation. It must be safe to repeat after a failure.
 * @param platform - The operating system, as in `process.platform`. Defaults to the current one.
 * @returns What the operation returns.
 * @throws The operation's last error, when it is of another kind or outlasts the retries.
 *
 * @internal
 */
export async function retryTransientFs<T>(
    operation: () => Promise<T>,
    platform: NodeJS.Platform = process.platform,
): Promise<T> {
    for (const delay of platform === 'win32' ? RETRY_DELAYS : []) {
        try {
            return await operation();
        } catch (error: unknown) {
            if (!isRecord(error) || !TRANSIENT_CODES.has(error['code'])) {
                throw error;
            }
        }
        await new Promise((resolve) => {
            setTimeout(resolve, delay);
        });
    }
    return operation();
}
