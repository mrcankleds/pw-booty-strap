/**
 * What the commands that write files share: reading `playwright.config.ts`, writing source text, and
 * never replacing a file of the user's.
 */

export {
    assertGenerationRuntime,
    findConfigFile,
    importProjectFile,
    loadApiSettings,
    loadTestDir,
    loadUiSettings,
    loadUsedParts,
    type ILoadedUiSettings,
} from './config-file.ts';
export { FileWriter } from './FileWriter.ts';
export { GENERATED_MARKER, importPath, isGenerated, keyOf, literal, quote } from './source-text.ts';
