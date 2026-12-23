// Downloads and verifies the pinned test targets: `node tests/targets/harness/fetch.ts` (Node 22.18+).
// `--check` verifies the cache offline and exits non-zero on any problem.

import { ensureTarget, verifyCache, CACHE_ROOT } from './cache.ts';
import { ALL_TARGETS } from './manifest/index.ts';

if (process.argv.includes('--check')) {
    const problems = await verifyCache();
    if (problems.length > 0) {
        process.stderr.write(`${problems.join('\n')}\nRun: node tests/targets/harness/fetch.ts\n`);
        process.exit(1);
    }
    process.stdout.write('targets cache is valid\n');
} else {
    try {
        let downloaded = 0;
        let repaired = 0;
        let cached = 0;
        for (const target of ALL_TARGETS) {
            for (const report of await ensureTarget(target)) {
                if (report.action === 'repaired') {
                    repaired += 1;
                    process.stderr.write(
                        `CORRUPT cache entry repaired: ${report.target}:${report.path}\n`,
                    );
                } else if (report.action === 'downloaded') {
                    downloaded += 1;
                } else {
                    cached += 1;
                }
            }
        }
        process.stdout.write(
            `targets ready in ${CACHE_ROOT}: ${String(downloaded)} downloaded, ${String(repaired)} repaired, ${String(cached)} already cached\n`,
        );
    } catch (error: unknown) {
        process.stderr.write(`${error instanceof Error ? error.message : String(error)}\n`);
        process.exit(1);
    }
}
