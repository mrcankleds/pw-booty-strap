import { describe, expect, test } from 'bun:test';
import { rejectionOf } from '../testing/rejection-of.ts';
import { retryTransientFs } from './transient-fs.ts';

/** An operation that fails a number of times with a code, then succeeds, counting its calls. */
function failing(times: number, code: string): { run: () => Promise<string>; calls: () => number } {
    let calls = 0;
    return {
        run: async () => {
            calls += 1;
            return calls <= times
                ? Promise.reject(Object.assign(new Error(code), { code }))
                : Promise.resolve('done');
        },
        calls: () => calls,
    };
}

describe('retryTransientFs', () => {
    for (const code of ['EACCES', 'EBUSY', 'EPERM']) {
        test(`on Windows, repeats an operation that fails with ${code}`, async () => {
            const operation = failing(2, code);
            expect(await retryTransientFs(operation.run, 'win32')).toBe('done');
            expect(operation.calls()).toBe(3);
        });
    }

    test('on Windows, reports a lasting failure', async () => {
        const operation = failing(Infinity, 'EPERM');
        expect(await rejectionOf(retryTransientFs(operation.run, 'win32'))).toBe('EPERM');
        expect(operation.calls()).toBe(7);
    });

    test('on Windows, reports any other failure at once', async () => {
        const operation = failing(1, 'EEXIST');
        expect(await rejectionOf(retryTransientFs(operation.run, 'win32'))).toBe('EEXIST');
        expect(operation.calls()).toBe(1);
    });

    test('elsewhere, reports a permission failure at once', async () => {
        const operation = failing(1, 'EACCES');
        expect(await rejectionOf(retryTransientFs(operation.run, 'linux'))).toBe('EACCES');
        expect(operation.calls()).toBe(1);
    });
});
