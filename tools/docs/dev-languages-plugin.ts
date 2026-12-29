import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { createServer } from 'node:net';
import type { Plugin } from '@docusaurus/types';
import { BASE_URL } from './links.ts';
import { LANGUAGES } from './languages.ts';

/** Tells a server that this plugin started where the first one is. */
const FIRST_SERVER = 'DOCS_FIRST_SERVER';

/** How often to ask a new server whether it is ready, in milliseconds. */
const POLL_INTERVAL = 250;

/** The parts of a request and its response that this plugin uses. */
interface IRequest {
    readonly url?: string;
    readonly headers: { readonly host?: string };
}
interface IResponse {
    readonly writeHead: (status: number, headers?: Record<string, string>) => IResponse;
    readonly end: (text?: string) => void;
}

/** The language of an address, or `undefined` for one outside the site, such as `/ws`. */
const languageOf = (url: string): string | undefined => {
    if (!url.startsWith(BASE_URL)) {
        return undefined;
    }
    const [first = ''] = url.slice(BASE_URL.length).split(/[/?#]/u);
    return first !== 'en' && Object.hasOwn(LANGUAGES, first) ? first : 'en';
};

/** A port that nothing uses. */
const findPort = async (): Promise<number> => {
    const server = createServer().listen(0, 'localhost');
    await once(server, 'listening');
    const address = server.address();
    server.close();
    await once(server, 'close');
    if (address === null || typeof address === 'string') {
        throw new Error('Found no free port.');
    }
    return address.port;
};

/** Starts the site in one language, and returns its origin once it answers. */
const startLanguage = async (language: string, firstServer: string): Promise<string> => {
    const port = await findPort();
    const origin = `http://localhost:${port}`;
    const [, docusaurus = ''] = process.argv;
    const server = spawn(
        process.execPath,
        [docusaurus, 'start', '--locale', language, '--port', String(port), '--no-open'],
        {
            stdio: ['ignore', 'ignore', 'inherit'],
            env: {
                ...process.env,
                [FIRST_SERVER]: firstServer,
                // Two servers cannot share the folder that Docusaurus writes its own files to.
                DOCUSAURUS_GENERATED_FILES_DIR_NAME: `node_modules/.docusaurus-${language}`,
            },
        },
    );
    process.once('exit', () => server.kill());
    const isReady = async (): Promise<boolean> =>
        fetch(origin).then(
            () => true,
            () => false,
        );
    while (!(await isReady())) {
        if (server.exitCode !== null) {
            throw new Error(`The site in ${language} did not start. See the terminal.`);
        }
        await new Promise((resolve) => {
            setTimeout(resolve, POLL_INTERVAL);
        });
    }
    return origin;
};

/**
 * Docusaurus plugin: makes the language menu work under `docs:dev`.
 *
 * @remarks
 * A development server of Docusaurus has one language only, and answers "page not found" for the
 * others. This starts a second server the first time that somebody opens another language, and sends
 * the browser there. The built site does not use it.
 */
export const devLanguagesPlugin = (context: {
    readonly i18n: { readonly currentLocale: string };
}): Plugin => {
    const servers = new Map<string, Promise<string>>();

    /** Where a language is served. Only the first server starts others. */
    const originOf = async (language: string, firstServer: string): Promise<string> => {
        const known = process.env[FIRST_SERVER];
        if (known !== undefined) {
            return known;
        }
        const running = servers.get(language) ?? startLanguage(language, firstServer);
        servers.set(language, running);
        return running.catch((error: unknown) => {
            servers.delete(language); // so that the next visit tries again
            throw error;
        });
    };

    const middleware = (request: IRequest, response: IResponse, next: () => void): void => {
        const { url = '/', headers } = request;
        const language = languageOf(url);
        if (language === undefined || language === context.i18n.currentLocale) {
            next();
            return;
        }
        originOf(language, `http://${headers.host ?? 'localhost:3000'}`).then(
            (origin) => {
                response.writeHead(302, { Location: `${origin}${url}` }).end();
            },
            (error: unknown) => {
                response.writeHead(500).end(String(error));
            },
        );
    };

    // The types of Docusaurus leave out `devServer`, which it does read.
    const settings: object = {
        devServer: {
            // Docusaurus calls its own function with the same list, and then adds what this one
            // returns. The languages have to come first, before its page for unknown addresses.
            setupMiddlewares: (middlewares: unknown[]): unknown[] => {
                middlewares.unshift({ name: 'dev-languages', middleware });
                return [];
            },
        },
    };

    return {
        name: 'dev-languages',
        configureWebpack: (_config, isServer) => (isServer ? {} : settings),
    };
};
