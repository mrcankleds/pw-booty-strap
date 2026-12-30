import { describe, expect, test } from 'bun:test';
import { OptionsError } from '../options.ts';
import { instructionFiles, parseAssistants, skillFolders, withAiValue } from './assistants.ts';

describe('parseAssistants', () => {
    test('reads each name once, whatever its case and spaces', () => {
        expect(parseAssistants('Claude, codex,,claude')).toEqual(['claude', 'codex']);
    });

    test.each([
        ['cluade', 'Unknown assistant "cluade". Did you mean claude?'],
        ['claude,windsurf', 'Unknown assistant "windsurf". Choose from: claude, codex,'],
        ['code', 'If it is a folder, write ./code'],
        [' , ', 'No assistant is named. Choose from:'],
    ])('refuses %j', (list, message) => {
        expect(() => parseAssistants(list)).toThrow(OptionsError);
        expect(() => parseAssistants(list)).toThrow(message);
    });
});

describe('withAiValue', () => {
    test.each([
        ['--ai', '--ai='],
        ['--ai my-tests', '--ai= my-tests'],
        ['--ai ./claude', '--ai= ./claude'],
        ['--ai --pom', '--ai= --pom'],
        ['my-tests --ai claude,codex', 'my-tests --ai claude,codex'],
        // Refused later, with a suggestion, instead of taken for a folder.
        ['--ai cluade', '--ai cluade'],
        ['--ai claude-code', '--ai claude-code'],
        ['--ai=codex', '--ai=codex'],
        ['-- --ai', '-- --ai'],
    ])('turns %j into %j', (typed, expected) => {
        expect(withAiValue(typed.split(' ')).join(' ')).toBe(expected);
    });
});

test('assistants that read the same folder share one skill', () => {
    const settings = { assistants: ['codex', 'cursor', 'claude'], isLearning: false } as const;
    expect(skillFolders(settings)).toEqual([
        '.agents/skills/pw-booty-strap',
        '.claude/skills/pw-booty-strap',
    ]);
    expect(instructionFiles(settings)).toEqual(['AGENTS.md', 'CLAUDE.md']);
});
