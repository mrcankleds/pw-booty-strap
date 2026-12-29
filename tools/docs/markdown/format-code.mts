import type { Biome } from '@biomejs/js-api/nodejs';
import config from '../../../biome.json' with { type: 'json' };

/** The same source-code formatting conventions as the repository. */
const { formatter: FORMATTER, javascript: JAVASCRIPT } = config;

/** An in-memory Biome project shared by the documentation renderers. */
interface IFormatter {
    /** The formatter instance backed by Biome's Node bindings. */
    readonly biome: Biome;
    /** The project holding the formatting settings. */
    readonly projectKey: number;
}

/** Loaded only when a renderer needs to format code. */
let workspace: Promise<IFormatter> | undefined;

/**
 * Opens the workspace for documentation snippets.
 *
 * @returns The formatter workspace.
 */
async function openWorkspace(): Promise<IFormatter> {
    const bindings = await import('@biomejs/js-api/nodejs');
    const biome = new bindings.Biome();
    const { projectKey } = biome.openProject();
    return { biome, projectKey };
}

/**
 * Formats a code sample with the project's conventions and its own display width.
 *
 * @param code - The source text.
 * @param extension - The snippet language.
 * @param width - How wide it can be on the page.
 * @param indent - Indentation used by the original sample.
 * @returns The formatted code.
 * @throws An error if Biome cannot parse the snippet.
 */
export async function formatCode(
    code: string,
    extension: 'js' | 'ts',
    width = FORMATTER.lineWidth,
    indent = FORMATTER.indentWidth,
): Promise<string> {
    const { biome, projectKey } = await (workspace ??= openWorkspace());
    biome.applyConfiguration(projectKey, {
        formatter: {
            indentStyle: FORMATTER.indentStyle === 'tab' ? 'tab' : 'space',
            indentWidth: indent,
            lineWidth: width,
        },
        javascript: {
            formatter: {
                quoteStyle: JAVASCRIPT.formatter.quoteStyle === 'double' ? 'double' : 'single',
            },
        },
    });
    const result = biome.formatContent(projectKey, code, { filePath: `snippet.${extension}` });
    if (result.diagnostics.some(({ severity }) => severity === 'error' || severity === 'fatal')) {
        throw new Error('Biome could not parse the documentation snippet.');
    }
    return result.content;
}
