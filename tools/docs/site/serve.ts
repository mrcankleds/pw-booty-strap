import { readFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { extname, join, resolve } from 'node:path';
import { BASE_URL } from './links.ts';

/** The types that a browser does not work out by itself. */
const TYPES: Readonly<Record<string, string>> = {
    '.css': 'text/css',
    '.html': 'text/html; charset=utf-8',
    '.js': 'text/javascript',
    '.json': 'application/json',
    '.svg': 'image/svg+xml',
    '.txt': 'text/plain; charset=utf-8',
};

/** Not the port of `docs:dev`, so that both can run at once. */
const PORT = 3001;
const folder = resolve(process.argv[2] ?? join(import.meta.dirname, '..', 'build'));

/** The file for an address: a page is a folder with an `index.html`, with or without the slash. */
const fileFor = (path: string): string =>
    join(folder, extname(path) === '' ? join(path, 'index.html') : path);

/**
 * Shows the built site at the address it has on GitHub Pages: `bun run docs:serve [folder]`.
 * `docusaurus serve` cannot, because it takes a name that ends in `.woff2` for a page, so the fonts
 * are missing.
 */
const server = createServer((request, response) => {
    const { pathname } = new URL(request.url ?? '/', 'http://localhost');
    if (!pathname.startsWith(BASE_URL)) {
        response.writeHead(302, { Location: BASE_URL }).end();
        return;
    }
    const send = async (status: number, file: string): Promise<void> => {
        const body = await readFile(file);
        const type = TYPES[extname(file)];
        response.writeHead(status, type === undefined ? {} : { 'Content-Type': type }).end(body);
    };
    send(200, fileFor(decodeURI(pathname.slice(BASE_URL.length))))
        .catch(() => send(404, join(folder, '404.html')))
        .catch(() => response.writeHead(404).end('Build the site first: bun run docs:build'));
});

// Only this computer can open it.
server.listen(PORT, 'localhost', () => {
    process.stdout.write(`The documentation site: http://localhost:${PORT}${BASE_URL}\n`);
});
