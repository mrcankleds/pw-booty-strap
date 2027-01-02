/**
 * What the commands that write files share: reading `playwright.config.ts`, writing source text, and
 * never replacing a file of the user's.
 */

export {
    assertGenerationRuntime,
    findConfigFile,
    importProjectFile,
    loadApiSettings,
    loadRunSettings,
    loadTestDir,
    loadUiSettings,
    loadUsedParts,
    type ILoadedRunSettings,
    type ILoadedUiSettings,
} from './config-file.ts';
export { FileWriter } from './FileWriter.ts';
export {
    CREATED_ONCE_NOTE,
    GENERATED_MARKER,
    importPath,
    indented,
    isGenerated,
    keyOf,
    literal,
    quote,
    testFileHeader,
} from './source-text.ts';
