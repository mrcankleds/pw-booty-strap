import { expect, test } from 'bun:test';
import { existsSync, globSync, readFileSync } from 'node:fs';
import path from 'node:path';
import ts from 'typescript6';
import { SMALL_SCREEN_WIDTH } from '../lib/settings/index.ts';
import type { TPageTestTitle } from '../pom/index.ts';
import { neededScores, SCORES } from '../pom/lighthouse/scores.ts';
import { UI_TEST_KINDS } from '../ui/settings.ts';

const ROOT = path.resolve(import.meta.dir, '../..');
/** Root Markdown files that git tracks. Other root Markdown is ignored by `.gitignore`. */
const ROOT_PAGES = ['README.md', 'CONTRIBUTING.md', 'SECURITY.md', 'CHANGELOG.md'];
/** What `--ai` writes for AI assistants. */
const AI_SKILL = 'templates/ai/SKILL.md';
const PAGES = [
    '*.md',
    '.github/MAINTAINING.md',
    'docs/*.md',
    AI_SKILL,
    'examples/*.md',
    'src/*/README.md',
    'tools/*/README.md',
    'tests/targets/NOTICE.md',
]
    .flatMap((pattern) => globSync(pattern, { cwd: ROOT }))
    .map((file) => file.replaceAll('\\', '/'))
    // Other Markdown in the root is a contributor's own notes, which git ignores.
    .filter((file) => file.includes('/') || ROOT_PAGES.includes(file))
    .sort((a, b) => a.localeCompare(b));

/** Pages whose `bun run` commands belong to this repository, not to a generated project. */
const CONTRIBUTOR_PAGES = PAGES.filter((file) =>
    /^(?:CONTRIBUTING|\.github|src|tools|examples)/.test(file),
);

interface IFence {
    readonly language: string;
    readonly line: number;
    readonly code: string;
}

interface IPage {
    readonly fences: readonly IFence[];
    /** The page without its code blocks, so that sample code is not read as Markdown. */
    readonly prose: string;
}

const read = (file: string): string => readFileSync(path.join(ROOT, file), 'utf8');

function parse(file: string): IPage {
    const fences: IFence[] = [];
    const prose = read(file).replace(
        /^( *)```([^\n]*)\n([\s\S]*?)^\1```$/gm,
        (block: string, _indent: string, language: string, code: string, offset: number) => {
            const line = read(file).slice(0, offset).split('\n').length;
            fences.push({ language: language.trim(), line, code });
            return block.replace(/[^\n]/g, '');
        },
    );
    return { fences, prose };
}

const headings = (prose: string): { level: number; text: string }[] =>
    [...prose.matchAll(/^(#{1,6}) (.+)$/gm)].map((match) => ({
        level: match[1]?.length ?? 0,
        text: match[2] ?? '',
    }));

/** The anchor GitHub gives a heading that its page has once. */
const slugOf = (heading: string): string =>
    heading
        .replace(/\[([^\]]*)\]\([^)]*\)/g, '$1')
        .toLowerCase()
        .replace(/[^\p{L}\p{N}\s_-]/gu, '')
        .replaceAll(' ', '-');

/** The anchors GitHub gives a page's headings; repeated headings get a numbered suffix. */
function anchors(file: string): Set<string> {
    const found = new Set<string>();
    for (const { text } of headings(parse(file).prose)) {
        const slug = slugOf(text);
        let unique = slug;
        for (let count = 1; found.has(unique); count += 1) {
            unique = `${slug}-${count}`;
        }
        found.add(unique);
    }
    return found;
}

/** Explains why a relative link is broken, or returns nothing when it works. */
function linkProblem(file: string, link: string): string | undefined {
    const [target = '', anchor] = link.split('#');
    const resolved =
        target === ''
            ? file
            : path.posix.normalize(path.posix.join(path.posix.dirname(file), target));
    if (!existsSync(path.join(ROOT, resolved))) {
        return `${link}: no such file`;
    }
    const checkable = anchor !== undefined && resolved.endsWith('.md');
    return checkable && !anchors(resolved).has(anchor) ? `${link}: no such heading` : undefined;
}

test.each(PAGES)('%s has one title and no skipped heading level', (file) => {
    const levels = headings(parse(file).prose).map((heading) => heading.level);
    expect(levels[0]).toBe(1);
    expect(levels.filter((level) => level === 1)).toHaveLength(1);
    const skipped = levels.filter((level, index) => level > (levels[index - 1] ?? 0) + 1);
    expect(skipped).toEqual([]);
});

/** Joining words that stay lower-case in a heading unless they open or close it. */
const LOWER_CASE_WORDS = new Set([
    'a',
    'an',
    'the',
    'and',
    'or',
    'of',
    'in',
    'to',
    'for',
    'with',
    'from',
    'by',
    'on',
    'at',
]);

/**
 * The words of a heading that break Title Case: a capitalised joining word in the middle, or a word
 * that starts in lower case. Code spans, file names and hyphenated names are not checked.
 */
function titleCaseProblems(heading: string): string[] {
    const words = heading.split(' ');
    return words.flatMap((word, index) => {
        const letter = /\p{L}/u.exec(word)?.[0];
        if (letter === undefined || word.includes('`') || /[./-]/.test(word)) {
            return [];
        }
        const edge = index === 0 || index === words.length - 1;
        let wrong = letter !== letter.toUpperCase();
        if (LOWER_CASE_WORDS.has(word.toLowerCase()) && !edge) {
            wrong = word !== word.toLowerCase();
        }
        return wrong ? [word] : [];
    });
}

test('the heading case check flags lower-case words and keeps joining words small', () => {
    expect(titleCaseProblems('Page objects')).toEqual(['objects']);
    expect(titleCaseProblems('Logging in Through The UI')).toEqual(['The']);
    expect(titleCaseProblems('Where Do I Change …?')).toEqual([]);
});

test.each(PAGES)('%s uses Title Case in every heading', (file) => {
    const problems = headings(parse(file).prose).flatMap(({ text }) =>
        titleCaseProblems(text).map((word) => `${text}: "${word}"`),
    );
    expect(problems).toEqual([]);
});

/** A heading that asks, or that starts like a question, instead of naming what its section holds. */
const QUESTION_HEADING = /^(?:Who|What|When|Where|Which|Why|How|Is|Are|Do|Does|Can|Should)\b|\?$/u;

test('the question check flags headings that ask, and leaves those that inform', () => {
    const texts = ['Who May Do What', 'Ready?', 'How to Choose Areas', 'Permissions', 'Islands'];
    expect(texts.filter((text) => QUESTION_HEADING.test(text))).toEqual(texts.slice(0, 3));
});

test.each(PAGES)('%s has headings that name their content, not questions', (file) => {
    const texts = headings(parse(file).prose).map(({ text }) => text);
    expect(texts.filter((text) => QUESTION_HEADING.test(text))).toEqual([]);
});

/** A bullet with the lines that continue it, up to the next bullet, step, table, quote or gap. */
const BULLET = /^ *- .*(?:\n(?! *(?:[-#|>]|\d+\.|$)).*)*/gmu;

/** The last line of every bullet that ends with a full stop. */
const bulletsWithFullStop = (prose: string): string[] =>
    [...prose.matchAll(BULLET)]
        .map(([bullet]) => bullet.trim().split('\n').at(-1) ?? '')
        .filter((line) => /[^.]\.(?:\*\*)?$/u.test(line));

test('the bullet check looks at the end of a bullet, and at nothing else', () => {
    expect(bulletsWithFullStop('- One. Two\n- Three.\n- Four\n  goes on.\n\nText.')).toEqual([
        '- Three.',
        '  goes on.',
    ]);
    expect(bulletsWithFullStop('- And so on...\n1. A step.')).toEqual([]);
});

// NOTICE.md is about the licences of others.
test.each(PAGES.filter((file) => !file.endsWith('NOTICE.md')))(
    '%s has no full stop at the end of a bullet',
    (file) => {
        // What the changelog says about released versions stays as it was.
        const [current = ''] = parse(file).prose.split('\n## 0.5.1 ');
        expect(bulletsWithFullStop(current)).toEqual([]);
    },
);

test.each(PAGES)('%s names a language for every code block', (file) => {
    const unnamed = parse(file).fences.filter((fence) => fence.language === '');
    expect(unnamed.map((fence) => `${file}:${fence.line}`)).toEqual([]);
});

test.each(PAGES)('%s has working relative links and described images', (file) => {
    const { prose } = parse(file);
    const links = [...prose.matchAll(/\]\(([^)\s]+)\)/g)].map((match) => match[1] ?? '');
    const relative = links.filter((link) => !/^(?:[a-z][a-z0-9+.-]*:|\/\/)/i.test(link));
    expect(relative.flatMap((link) => linkProblem(file, link) ?? [])).toEqual([]);
    expect(prose).not.toMatch(/!\[\s*\]\(/);
});

/** The guides, without the index of them. */
const GUIDES = PAGES.filter((file) => file.startsWith('docs/') && file !== 'docs/README.md');

/** A guide with more sections than this needs a menu. */
const SECTIONS_WITHOUT_MENU = 3;

test.each(GUIDES)('%s lists its sections under "On this page", in order', (file) => {
    const { prose } = parse(file);
    const sections = headings(prose)
        .filter(({ level }) => level === 2)
        .map(({ text }) => slugOf(text));
    const menu = /^\*\*On this page:\*\*[\s\S]*?\n\n/mu.exec(prose)?.[0];
    if (menu === undefined) {
        expect(sections.length).toBeLessThanOrEqual(SECTIONS_WITHOUT_MENU);
        return;
    }
    const listed = [...menu.matchAll(/\]\(#([^)]+)\)/gu)].map((match) => match[1] ?? '');
    // A menu may also list subsections.
    expect(listed.filter((anchor) => sections.includes(anchor))).toEqual(sections);
});

test.each([
    ['README.md', 'docs/'],
    ['docs/README.md', ''],
])('the guide list in %s has every guide', (file, folder) => {
    // In the root README, a link elsewhere on the page does not count.
    const [, list = read(file)] = read(file).split('\n## Guides\n');
    const missing = GUIDES.map((guide) => path.posix.basename(guide)).filter(
        (guide) => !list.includes(`](${folder}${guide})`),
    );
    expect(missing).toEqual([]);
});

test('the config with every check names each kind of test, and the default scores of each device', () => {
    const config = parse('docs/generated-ui-tests.md').fences.find(({ code }) =>
        code.includes('agenticBrowsing'),
    );
    const settings = [...(config?.code ?? '').matchAll(/^ {8}(\w+): (?:true|\{)/gmu)];
    expect(settings.map(([, name]) => name)).toEqual([...UI_TEST_KINDS]);
    const scores = [...(config?.code ?? '').matchAll(/^ {16}(\w+): '?(\w+)'?,$/gmu)];
    const defaults = SCORES.map(([name, , minimum]) => [name, String(minimum)]);
    expect(scores.map(([, name, score]) => [name, score])).toEqual([...defaults, ...defaults]);
});

test('the README and Get Started name the same starting points', () => {
    const commandsIn = (file: string): readonly string[] => {
        const section = read(file).split('\n## Starting Points\n')[1]?.split('\n## ')[0] ?? '';
        return [...section.matchAll(/`(npx [^`]+)`/gu)].map(([, command = '']) => command);
    };
    expect(commandsIn('README.md')).toHaveLength(5);
    expect(commandsIn('docs/getting-started.md')).toEqual(commandsIn('README.md'));
});

const { scripts: SCRIPTS } = JSON.parse(read('package.json')) as {
    scripts: Record<string, string>;
};

test.each(CONTRIBUTOR_PAGES)('%s only mentions scripts that exist', (file) => {
    const mentioned = [...read(file).matchAll(/\bbun run ([a-z][\w:-]*)/g)].map(
        (match) => match[1] ?? '',
    );
    expect(mentioned.filter((name) => !(name in SCRIPTS))).toEqual([]);
});

/** The code and workflows in which a name has to occur. Unit tests, such as this one, do not count. */
const SOURCE = [
    'src/**/*.ts',
    'tests/**/*.ts',
    'tools/docs/typedoc/**/*.ts',
    '.github/workflows/*.yml',
]
    .flatMap((pattern) => globSync(pattern, { cwd: ROOT }))
    .filter((file) => !file.endsWith('.test.ts'))
    .map((file) => read(file))
    .join('\n');

/**
 * Whether the repository has what a code span names. Only paths to a file from the root and names such
 * as `resolveOptions` or `OPTIONAL_LAYERS` are checked; anything else counts as known.
 */
function isKnownName(span: string): boolean {
    if (/^(?:src|tests|tools|docs|config|templates)\/[\w./-]+\.\w+$/.test(span)) {
        return existsSync(path.join(ROOT, span));
    }
    const isName = /^[A-Za-z]+[a-z][A-Z]\w*$|^[A-Z]+_[A-Z_]+$/.test(span);
    return !isName || new RegExp(`\\b${span}\\b`).test(SOURCE);
}

test('the check of names in the contributor pages finds a file and a function that are gone', () => {
    expect(isKnownName('src/cli.ts')).toBe(true);
    expect(isKnownName('src/gone.ts')).toBe(false);
    expect(isKnownName('resolveOptions')).toBe(true);
    expect(isKnownName('resolveNothing')).toBe(false);
});

// The pages in `examples/` name files of a user's project instead.
const REPOSITORY_PAGES = CONTRIBUTOR_PAGES.filter((file) => !file.startsWith('examples/'));

test.each(REPOSITORY_PAGES)('%s only names files and code that exist', (file) => {
    const spans = [...parse(file).prose.matchAll(/`([^`\n]+)`/g)].map((match) => match[1] ?? '');
    expect(spans.filter((span) => !isKnownName(span))).toEqual([]);
});

test('the changelog has a section for the version in package.json', () => {
    const { version } = JSON.parse(read('package.json')) as { version: string };
    const versions = [
        ...read('CHANGELOG.md').matchAll(/^## (\S+) - (?:Unreleased|\d{4}-\d{2}-\d{2})$/gm),
    ];
    expect(versions.map((match) => match[1])).toContain(version);
});

test('the contributor guide lists every script', () => {
    const listed = new Set(
        [...read('CONTRIBUTING.md').matchAll(/^\| `bun run ([\w:-]+)`/gm)].map((match) => match[1]),
    );
    // npm runs `prepublishOnly` by itself before publishing.
    const expected = Object.keys(SCRIPTS).filter((name) => name !== 'prepublishOnly');
    expect(expected.filter((name) => !listed.has(name))).toEqual([]);
});

/** Where each command declares its flags, and the page of `--help` that explains them. */
const COMMAND_FILES = {
    '[directory]': ['src/cli.ts', 'src/cli.ts'],
    add: ['src/scaffold/add/add-command.ts', 'src/cli.ts'],
    generate: ['src/generate-command.ts', 'src/generate-command.ts'],
    'generate-api': ['src/api/generate/command.ts', 'src/api/generate/command.ts'],
    'generate-ui': ['src/ui/command.ts', 'src/ui/command.ts'],
    draft: ['src/ui/draft/command.ts', 'src/ui/draft/command.ts'],
    'clean-up': ['src/api/clean-up-command.ts', 'src/api/clean-up-command.ts'],
} as const;

/** The flags that a file declares, and those that it takes from `COMMON_OPTIONS`. */
function flagsIn(file: string): string[] {
    const declared = /OPTIONS = \{\n([\s\S]*?)\n\} as const/u.exec(read(file))?.[1] ?? '';
    const own = [...declared.matchAll(/^ {4}'?([\w-]+)'?: \{ type:/gmu)].map(
        (match) => `--${match[1] ?? ''}`,
    );
    return declared.includes('...COMMON_OPTIONS')
        ? [...own, ...flagsIn('src/lib/process/command.ts')]
        : own;
}

test.each(Object.entries(COMMAND_FILES))(
    'the help and the guide list every flag of %s',
    (command, [source, help]) => {
        const flags = flagsIn(source);
        expect(flags).toContain('--help');
        const helpText = /HELP = `([\s\S]*?)\n`;/u.exec(read(help))?.[1] ?? '';
        // In the guide's table, the flags of a command follow the row with its name in bold.
        const rows = read('docs/getting-started.md').split('| **`pw-booty-strap ');
        // What follows the name tells `generate` from `generate-api`.
        const guide = rows.find((row) => /^[` ]/u.test(row.replace(command, ''))) ?? '';
        const isListed = (text: string, flag: string) =>
            new RegExp(`${flag}(?![\\w-])`, 'u').test(text);
        expect(flags.filter((flag) => !isListed(helpText, flag))).toEqual([]);
        expect(flags.filter((flag) => !isListed(guide, `\`${flag}`))).toEqual([]);
    },
);

/**
 * Errors that only mean a sample leaves out its surroundings: a name declared elsewhere, a file of
 * the reader's own project, or a callback parameter whose type comes from one of those.
 */
const MISSING_CONTEXT = new Set([2304, 2552, 2593, 18004, 7006, 7031]);
const UNRESOLVED_MODULE = 2307;

function isMissingContext(diagnostic: ts.Diagnostic): boolean {
    const message = ts.flattenDiagnosticMessageText(diagnostic.messageText, '\n');
    return (
        MISSING_CONTEXT.has(diagnostic.code) ||
        (diagnostic.code === UNRESOLVED_MODULE && message.includes("module './"))
    );
}

/**
 * A sample, together with the page object that it imports when the same guide shows that file above it.
 * Without it, the compiler would not know what is on the page.
 */
function withShownPage({ code, line }: IFence, fences: readonly IFence[]): string {
    const [importLine, page] = /^import .* from '\.(\/pages\/[^']+)\.js';\n/mu.exec(code) ?? [];
    if (importLine === undefined) {
        return code;
    }
    // The first line of a sample is a comment with its path.
    const shown = fences.findLast(
        (fence) =>
            fence.line < line && (fence.code.split('\n')[0] ?? '').endsWith(`${String(page)}.ts`),
    );
    return shown === undefined ? code : `${shown.code}\n${code.replace(importLine, '')}`;
}

/** Where a sample pretends to live; forward slashes, as the compiler expects on every system. */
const sampleName = (label: string): string =>
    path.join(ROOT, 'docs', `${label}.ts`).replaceAll('\\', '/');

/** Stands in for a generated registry, which is what makes API names such as `'users'` valid. */
const REGISTRY = `import type { IApiDefinition, IGraphqlDefinition } from 'pw-booty-strap/api';
// Registers \`users\` with real endpoints, as a generated registry does.
import type {} from '../tests/api/fixtures/users-wrapper.ts';
declare module 'pw-booty-strap/api' {
    interface IApiRegistry {
        example: IApiDefinition;
        reviews: IGraphqlDefinition<'reviews', IReviews>;
    }
}
interface IReview { name: 'Review'; fields: { id: { type: string } } }
interface IReviews {
    query: {
        name: 'Query';
        fields: { review: { type: IReview; args: { id: string } } };
    };
    mutation: {
        name: 'Mutation';
        fields: {
            createReview: {
                type: IReview;
                args: { input: { productId: string; rating: number; text: string } };
            };
            deleteReview: { type: boolean; args: { id: string } };
        };
    };
}`;

/** Type-checks samples in memory against the package's source, as separate modules. */
function sampleProblems(samples: ReadonlyMap<string, string>): string[] {
    const files = new Map([...samples, [sampleName('registry'), REGISTRY]]);
    const options: ts.CompilerOptions = {
        target: ts.ScriptTarget.ES2023,
        module: ts.ModuleKind.NodeNext,
        moduleResolution: ts.ModuleResolutionKind.NodeNext,
        moduleDetection: ts.ModuleDetectionKind.Force,
        types: ['node'],
        typeRoots: [path.join(ROOT, 'node_modules/@types')],
        strict: true,
        noEmit: true,
        skipLibCheck: true,
        allowImportingTsExtensions: true,
        // Source, never `dist/`, which a clean checkout does not have.
        paths: Object.fromEntries(
            ['', '/pom', '/api', '/auth'].map((entry) => [
                `pw-booty-strap${entry}`,
                [path.join(ROOT, `src${entry}`, 'index.ts')],
            ]),
        ),
    };
    const host = ts.createCompilerHost(options);
    const fileExists = host.fileExists.bind(host);
    const readFile = host.readFile.bind(host);
    host.fileExists = (name) => files.has(name) || fileExists(name);
    host.readFile = (name) => files.get(name) ?? readFile(name);
    host.getSourceFile = (name, languageVersion) => {
        const text = host.readFile(name);
        return text === undefined
            ? undefined
            : ts.createSourceFile(name, text, languageVersion, true);
    };
    const program = ts.createProgram([...files.keys()], options, host);
    return [...files.keys()].flatMap((name) => {
        const source = program.getSourceFile(name);
        return [
            ...program.getSyntacticDiagnostics(source),
            ...program.getSemanticDiagnostics(source),
        ]
            .filter((diagnostic) => !isMissingContext(diagnostic))
            .map(
                (diagnostic) =>
                    `${path.posix.basename(name)} TS${diagnostic.code}: ${ts.flattenDiagnosticMessageText(diagnostic.messageText, '\n')}`,
            );
    });
}

test('the sample checker reports a wrong export, member and argument', () => {
    const wrong = `import { Button, Nope } from 'pw-booty-strap/pom';
        declare const button: Button;
        await button.nope();
        await button.click('wrong');`;
    const codes = sampleProblems(new Map([[sampleName('wrong'), wrong]])).map(
        (problem) => /TS\d+/.exec(problem)?.[0],
    );
    expect(codes).toHaveLength(3);
}, 60_000);

/** The front page of the documentation site. */
const FRONT_PAGE = read('tools/docs/src/pages/index.tsx');

/** The generated tests of a sign-in page: the title, and the numbers that follow it by default. */
const SIGN_IN_TESTS: readonly (readonly [title: TPageTestTitle, numbers?: string])[] = [
    ['opens and shows its parts'],
    ['has no accessibility problems'],
    ['fits on a small screen', `${String(SMALL_SCREEN_WIDTH)} pixels wide`],
    ['can be used with only a keyboard'],
    ['meets its minimum Lighthouse scores on desktop', neededScores('desktop')],
    ['meets its minimum Lighthouse scores on mobile', neededScores('mobile')],
];

test('the front page and the picture in the README show tests that generate-ui writes', () => {
    const written = SIGN_IN_TESTS.map(([title, numbers]) =>
        numbers === undefined ? title : `${title} (${numbers})`,
    );
    const list = /GENERATED_TESTS = \[([^\]]*)\]/u.exec(FRONT_PAGE)?.[1] ?? '';
    expect([...list.matchAll(/'([^']+)'/gu)].map((match) => match[1])).toEqual(written);

    // In the picture, a long title goes on in a line of its own.
    const text = read('tools/docs/static/img/demo-ui.svg').replace(/<[^>]*>|\s+/gu, ' ');
    const lines = text.replace(/\s+/gu, ' ').split('✓ LoginPage › ').slice(1);
    expect(lines).toHaveLength(written.length);
    written.forEach((title, index) => {
        expect(lines[index]).toStartWith(title);
    });
});

test('TypeScript samples in the guides and on the front page compile against the package', () => {
    // These pages show whole files from examples/, which examples-guide.test.ts compares.
    const wholeFiles = new Set(['docs/examples.md', 'docs/examples-api.md']);
    const samples = PAGES.filter((file) => !wholeFiles.has(file)).flatMap((file) =>
        parse(file)
            .fences.filter((fence) => fence.language === 'ts')
            .map((fence): [string, string] => [
                // The whole path, because several folders have a README.md.
                sampleName(
                    `${file.slice(0, -'.md'.length).replaceAll('/', '-')}.line-${fence.line}`,
                ),
                withShownPage(fence, parse(file).fences),
            ]),
    );
    expect(samples.length).toBeGreaterThan(0);
    const frontPage = /SAMPLE = `([^`]+)`/u.exec(FRONT_PAGE)?.[1] ?? '';
    expect(frontPage).toContain('definePage');
    samples.push([sampleName('front-page'), frontPage]);
    expect(sampleProblems(new Map(samples))).toEqual([]);
}, 60_000);

test('TSDoc has no escaped slash, because TypeDoc prints it without the backslash', () => {
    // `/\/orders$/u` would be published as `//orders$/u`, a comment. Only `*\/` is meant to change.
    const problems = globSync('src/**/*.ts', { cwd: ROOT })
        .filter((file) => !file.endsWith('.test.ts'))
        .flatMap((file) =>
            read(file)
                .split('\n')
                .flatMap((line, index) =>
                    /^\s*\/?\*.*(?<!\*)\\\//u.test(line) ? [`${file}:${index + 1}`] : [],
                ),
        );
    expect(problems).toEqual([]);
});
