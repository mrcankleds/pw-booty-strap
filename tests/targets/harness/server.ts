import { createReadStream, readdirSync } from 'node:fs';
import { createServer, type Server } from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { cachedFilePath, CACHE_ROOT } from './cache.ts';
import { ALL_TARGETS, type ITarget } from './manifest/index.ts';

/** Our own pages, each of which loads a component library from the cache. */
const PAGES_DIR = fileURLToPath(new URL('./pages', import.meta.url));

const CONTENT_TYPES: Readonly<Record<string, string>> = {
    '.html': 'text/html; charset=utf-8',
    '.css': 'text/css; charset=utf-8',
    '.js': 'text/javascript; charset=utf-8',
    '.mjs': 'text/javascript; charset=utf-8',
    '.md': 'text/markdown; charset=utf-8',
    '.yml': 'text/yaml; charset=utf-8',
    '.yaml': 'text/yaml; charset=utf-8',
    '.json': 'application/json; charset=utf-8',
    '.jpg': 'image/jpeg',
    '.svg': 'image/svg+xml',
};

/** The URL path under which a manifest file is served: `/<target>/<repo path>`. */
export function servedPath(target: ITarget, file: string): string {
    return `/${target.name}/${file}`;
}

/** The URL path of one of our own pages, such as `mui` for `pages/mui.html`. */
export function libraryPage(name: string): string {
    return `/pages/${name}.html`;
}

/**
 * Serves the cached target files, and our own pages, over HTTP on 127.0.0.1.
 *
 * @remarks
 * Requests are matched against an exact allow-list built from the manifest and the pages folder, so the request path
 * never reaches the file system: traversal, dot-files and unlisted files simply 404.
 */
export class TargetServer {
    private readonly files = new Map<string, string>();
    private server: Server | undefined;

    public constructor(targets: readonly ITarget[] = ALL_TARGETS, cacheRoot: string = CACHE_ROOT) {
        for (const target of targets) {
            for (const file of target.files) {
                this.files.set(
                    servedPath(target, file.path),
                    cachedFilePath(target, file.path, cacheRoot),
                );
            }
        }
        for (const page of readdirSync(PAGES_DIR)) {
            this.files.set(`/pages/${page}`, path.join(PAGES_DIR, page));
        }
    }

    /** Starts listening on a free loopback port and returns the origin, e.g. `http://127.0.0.1:41234`. */
    public async start(): Promise<string> {
        const server = createServer((request, response) => {
            if (request.method !== 'GET' && request.method !== 'HEAD') {
                response.writeHead(405, { Allow: 'GET, HEAD' }).end();
                return;
            }
            let pathname: string;
            try {
                pathname = decodeURIComponent(
                    new URL(request.url ?? '/', 'http://127.0.0.1').pathname,
                );
            } catch {
                response.writeHead(400).end();
                return;
            }
            const file = this.files.get(pathname);
            if (file === undefined) {
                response.writeHead(404, { 'Content-Type': 'text/plain' }).end('Not found');
                return;
            }
            response.writeHead(200, {
                'Content-Type': CONTENT_TYPES[path.extname(file)] ?? 'application/octet-stream',
                'Cache-Control': 'no-store',
                'X-Content-Type-Options': 'nosniff',
            });
            if (request.method === 'HEAD') {
                response.end();
                return;
            }
            createReadStream(file)
                .on('error', () => response.destroy())
                .pipe(response);
        });
        this.server = server;
        await new Promise<void>((resolve, reject) => {
            server.once('error', reject);
            server.listen(0, '127.0.0.1', resolve);
        });
        const address = server.address();
        if (address === null || typeof address === 'string') {
            throw new Error('The target server did not bind to a TCP port.');
        }
        return `http://127.0.0.1:${String(address.port)}`;
    }

    /** Stops the server and drops open connections. */
    public async stop(): Promise<void> {
        const server = this.server;
        this.server = undefined;
        if (server === undefined) {
            return;
        }
        await new Promise<void>((resolve, reject) => {
            server.close((error) => {
                if (error === undefined) {
                    resolve();
                } else {
                    reject(error);
                }
            });
            server.closeAllConnections();
        });
    }
}
