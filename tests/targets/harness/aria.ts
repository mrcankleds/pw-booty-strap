import { TARGETS } from './manifest/index.ts';
import { servedPath } from './server.ts';

const PATTERNS = '/content/patterns';

/** The URL path of an APG example page, relative to the static server's origin. */
export function apgPath(pattern: string, example: string): string {
    return servedPath(TARGETS.aria, `${PATTERNS.slice(1)}/${pattern}/examples/${example}.html`);
}
