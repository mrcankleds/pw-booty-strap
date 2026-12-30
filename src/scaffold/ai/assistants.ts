// The AI assistants that a project can have a skill for, and where each one looks for it.

import { nearestMatch } from '../../lib/values/index.ts';
import { OptionsError } from '../options.ts';

/** The folder that Claude Code reads. */
const CLAUDE_FOLDER = '.claude/skills/pw-booty-strap';

/** The folder of the open Agent Skills format, which the other assistants share. */
const SHARED_FOLDER = '.agents/skills/pw-booty-strap';

/**
 * The assistants, by the name that `--ai` takes.
 *
 * @internal
 */
export const ASSISTANTS = {
    claude: { label: 'Claude Code', folder: CLAUDE_FOLDER, instructions: 'CLAUDE.md' },
    codex: { label: 'Codex', folder: SHARED_FOLDER, instructions: 'AGENTS.md' },
    copilot: { label: 'GitHub Copilot', folder: SHARED_FOLDER, instructions: 'AGENTS.md' },
    cursor: { label: 'Cursor', folder: SHARED_FOLDER, instructions: 'AGENTS.md' },
    gemini: {
        label: 'Antigravity or Gemini CLI',
        folder: SHARED_FOLDER,
        instructions: 'AGENTS.md',
    },
} as const;

/**
 * The name of an assistant.
 *
 * @internal
 */
export type TAssistant = keyof typeof ASSISTANTS;

/**
 * What the skill is written for.
 *
 * @internal
 */
export interface IAiSettings {
    /** The assistants, each once. */
    readonly assistants: readonly TAssistant[];
    /** Whether the user is learning, so that the assistant explains more and writes less. */
    readonly isLearning: boolean;
}

/** The names of {@link ASSISTANTS}, in the order to show them. */
export const ASSISTANT_NAMES = Object.keys(ASSISTANTS).filter(isAssistant);

/**
 * Tells whether a word names an assistant.
 *
 * @param word - The word, in lower case.
 * @returns `true` for a name in {@link ASSISTANTS}.
 *
 * @internal
 */
export function isAssistant(word: string): word is TAssistant {
    return Object.hasOwn(ASSISTANTS, word);
}

/**
 * Reads a list of assistants.
 *
 * @param list - Names with commas between them, such as `claude,codex`.
 * @returns The assistants, each once.
 * @throws {@link OptionsError} If a name is unknown, or there is none.
 *
 * @internal
 */
export function parseAssistants(list: string): readonly TAssistant[] {
    const names = list
        .split(',')
        .map((name) => name.trim().toLowerCase())
        .filter((name) => name !== '');
    const unknown = names.find((name) => !isAssistant(name));
    if (unknown !== undefined || names.length === 0) {
        const meant = unknown === undefined ? undefined : nearestMatch(unknown, ASSISTANT_NAMES);
        throw new OptionsError(
            [
                unknown === undefined
                    ? 'No assistant is named.'
                    : `Unknown assistant "${unknown}".`,
                ...(meant === undefined ? [] : [`Did you mean ${meant}?`]),
                `Choose from: ${ASSISTANT_NAMES.join(', ')}.`,
                ...(unknown === undefined ? [] : [`If it is a folder, write ./${unknown}`]),
            ].join(' '),
        );
    }
    return [...new Set(names.filter(isAssistant))];
}

/**
 * Tells whether the word after `--ai` belongs to it, and is not the folder of the project.
 *
 * @param word - The word as typed.
 * @returns `true` if it holds the name of an assistant, or nearly so.
 */
const looksLikeAssistants = (word: string): boolean =>
    !/[/\\]/u.test(word) &&
    word
        .toLowerCase()
        .split(',')
        .some(
            (name) =>
                ASSISTANT_NAMES.some((known) => name.includes(known)) ||
                nearestMatch(name, ASSISTANT_NAMES) !== undefined,
        );

/**
 * Lets `--ai` stand alone. `parseArgs` has no option with a value that may be left out, so it gets an
 * empty one.
 *
 * @param argv - The arguments as typed.
 * @returns The arguments, with `--ai=` in place of an `--ai` without assistants after it.
 *
 * @internal
 */
export function withAiValue(argv: readonly string[]): readonly string[] {
    const end = argv.indexOf('--');
    return argv.map((word, index) =>
        word === '--ai' &&
        (end === -1 || index < end) &&
        !looksLikeAssistants(argv[index + 1] ?? '')
            ? '--ai='
            : word,
    );
}

/**
 * Lists the folders that hold the skill. Several assistants can share one.
 *
 * @param settings - What the skill is written for.
 * @returns The folders, relative to the project and with forward slashes.
 *
 * @internal
 */
export const skillFolders = (settings: IAiSettings): readonly string[] => [
    ...new Set(settings.assistants.map((name) => ASSISTANTS[name].folder)),
];

/**
 * Lists the files where a project can keep instructions of its own for the assistants.
 *
 * @param settings - What the skill is written for.
 * @returns The file names.
 *
 * @internal
 */
export const instructionFiles = (settings: IAiSettings): readonly string[] => [
    ...new Set(settings.assistants.map((name) => ASSISTANTS[name].instructions)),
];
