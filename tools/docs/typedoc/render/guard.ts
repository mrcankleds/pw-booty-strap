/** A rule every generated page keeps, with the pattern that breaks it. */
interface IRule {
    /** What went wrong, in one phrase. */
    readonly problem: string;
    /** Whether a line breaks the rule. */
    readonly isBroken: (line: string) => boolean;
}

/** Rules for headings, prose and tables. */
const TEXT_RULES: readonly IRule[] = [
    {
        problem: 'generics or a link in a heading',
        isBroken: (line) => /^#+ .*(?:<|\]\()/.test(line),
    },
    {
        problem: 'a kind before the name in a heading below the title',
        isBroken: (line) =>
            /^##+ (?:Class|Interface|Type Alias|Function|Variable|Namespace): /.test(line),
    },
    {
        problem: 'two type links without a separator',
        isBroken: (line) =>
            /\]\([^)]*\)[`\\<>|&,\s]*\[[^\]]+\]\(/.test(line) && !line.startsWith('|'),
    },
    {
        problem: 'a table that is not Name | Description',
        isBroken: (line) => /^\|.*\bType\b.*\|$/.test(line) && !line.includes('`'),
    },
    {
        problem: 'a table row that does not start with a plain name',
        isBroken: (line) => line.startsWith('| `') && !/^\| `[\w$.]+` \|/.test(line),
    },
];

/** Rules for the inside of code blocks. */
const CODE_RULES: readonly IRule[] = [
    { problem: 'a link inside code', isBroken: (line) => /\]\([^)]*(?:\.md|#)[^)]*\)/.test(line) },
];

/**
 * Checks a finished page against the rules for the API Reference.
 *
 * @param markdown - The page.
 * @returns One message for each broken rule and line.
 */
export function findProblems(markdown: string): string[] {
    let inCode = false;
    return markdown.split('\n').flatMap((line) => {
        if (line.startsWith('```')) {
            inCode = !inCode;
            return [];
        }
        return (inCode ? CODE_RULES : TEXT_RULES)
            .filter(({ isBroken }) => isBroken(line))
            .map(({ problem }) => `${problem}: ${line}`);
    });
}
