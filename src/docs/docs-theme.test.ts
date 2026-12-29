import { expect, test } from 'bun:test';
import { globSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

const ROOT = join(import.meta.dir, '../..');
const TOKENS = 'tools/docs/src/css/tokens.css';
const read = (file: string): string => readFileSync(join(ROOT, file), 'utf8');

/** Every colour that is written as a value. */
const coloursOf = (text: string): string[] =>
    [...text.matchAll(/#[\da-f]{3,8}\b|\b(?:rgb|hsl)a?\([^)]*\)/giu)].map(([colour]) => colour);

/** The names and values between the braces of a block of CSS. */
const declarationsOf = (block: string): Map<string, string> =>
    new Map(
        [...block.matchAll(/^\s*(--[\w-]+):\s*([^;]+);/gmu)].map(([, name = '', value = '']) => [
            name,
            value,
        ]),
    );

/** The tokens, by name. */
const COLOURS = declarationsOf(/^:root \{([^}]*)\}/mu.exec(read(TOKENS))?.[1] ?? '');

/** What takes its look from the tokens: stylesheets, components, pages behind pictures, config. */
const STYLED = ['tools/docs/{,site/}*.{html,ts}', 'tools/docs/src/**/*.{css,tsx}']
    .flatMap((pattern) => globSync(pattern, { cwd: ROOT }))
    .map((file) => file.replaceAll('\\', '/'))
    .filter((file) => file !== TOKENS);

/** The drawings, which cannot read the tokens and so repeat their values. */
const LOGO = 'tools/docs/static/img/logo.svg';
const PICTURES = [LOGO, ...['ui', 'api'].map((demo) => `tools/docs/static/img/demo-${demo}.svg`)];

/** How bright a colour is, from 0 to 1, as WCAG defines it. */
const luminanceOf = (colour: string): number => {
    const [, digits = ''] = /^#([\da-f]{6}|[\da-f]{3})$/iu.exec(colour) ?? [];
    const pairs =
        digits.length === 3
            ? digits.match(/./gu)?.map((digit) => digit + digit)
            : digits.match(/../gu);
    const [red = NaN, green = NaN, blue = NaN] = (pairs ?? []).map((pair) => {
        const part = parseInt(pair, 16) / 255;
        return part <= 0.04045 ? part / 12.92 : ((part + 0.055) / 1.055) ** 2.4;
    });
    return 0.2126 * red + 0.7152 * green + 0.0722 * blue;
};

/** The contrast between two colours, from 1 to 21. */
const contrastOf = (first: string, second: string): number => {
    const [dark = NaN, light = NaN] = [luminanceOf(first), luminanceOf(second)].sort(
        (a, b) => a - b,
    );
    return (light + 0.05) / (dark + 0.05);
};

/** The value of a name. A name may stand for another one. */
const colourOf = (name: string): string => {
    const value = COLOURS.get(name) ?? '';
    const [, other] = /^var\((--[\w-]+)\)$/u.exec(value) ?? [];
    return other === undefined ? value : colourOf(other);
};

/** A minimum contrast, and which names have to reach it on which backgrounds. */
interface IRule {
    readonly minimum: number;
    readonly names: readonly string[];
    readonly on: readonly string[];
}

const RULES: readonly IRule[] = [
    {
        minimum: 4.5,
        names: ['--text-primary', '--text-secondary', '--accent', '--accent-hover', '--flourish'],
        on: ['--bg-canvas', '--bg-surface', '--bg-raised', '--bg-tint'],
    },
    {
        minimum: 4.5,
        names: ['comment', 'keyword', 'string', 'function', 'number'].map((n) => `--code-${n}`),
        on: ['--bg-surface', '--bg-tint'],
    },
    { minimum: 4.5, names: ['--bg-canvas'], on: ['--accent'] },
    { minimum: 4.5, names: ['--bg-stage'], on: ['--text-on-stage'] },
    { minimum: 4.5, names: ['--text-on-stage', '--accent'], on: ['--bg-stage'] },
    // Large letters, drawings, and the edges of a control.
    { minimum: 3, names: ['--brand-white', '--brand-red'], on: ['--brand-green'] },
    { minimum: 3, names: ['--border-strong'], on: ['--bg-canvas', '--bg-surface'] },
];

test('text on the documentation site is readable on every background', () => {
    const weak = RULES.flatMap(({ minimum, names, on }) =>
        names.flatMap((name) =>
            on.flatMap((background) => {
                const contrast = contrastOf(colourOf(name), colourOf(background));
                // A colour that is missing or written another way gives NaN, which also fails.
                return contrast >= minimum
                    ? []
                    : [`${name} on ${background}: ${contrast.toFixed(2)}, not ${minimum}`];
            }),
        ),
    );
    expect(weak).toEqual([]);
});

test('the documentation site takes its colours from tokens.css', () => {
    expect(STYLED).toContain('tools/docs/src/css/custom.css');
    const written = STYLED.flatMap((file) =>
        coloursOf(read(file)).map((colour) => `${file}: ${colour}`),
    );
    expect(written).toEqual([]);

    const known = new Set(coloursOf(read(TOKENS)));
    const unknown = PICTURES.flatMap((file) =>
        coloursOf(read(file))
            .filter((colour) => !known.has(colour))
            .map((colour) => `${file}: ${colour}`),
    );
    expect(unknown).toEqual([]);
});

test('the documentation site takes its text sizes from tokens.css', () => {
    // `inherit` and `0`, for an icon whose words are hidden, are not sizes of their own.
    const written = STYLED.flatMap((file) =>
        [...read(file).matchAll(/(?<!-)font-size: (?!var\(--size-|inherit;|0;)[^;]+;/gu)].map(
            ([size]) => `${file}: ${size}`,
        ),
    );
    // The page behind the social card is a picture of a fixed size.
    expect(written.filter((size) => !size.startsWith('tools/docs/social-card.html'))).toEqual([]);
});

test('the documentation site uses every token, and no name that does not exist', () => {
    // Docusaurus and its search define names of their own.
    const isOwn = (name: string): boolean => !/^--(?:ifm|docusaurus|search)-/u.test(name);
    const tokens = [...declarationsOf(read(TOKENS))].filter(([name]) => isOwn(name));
    const styles = STYLED.map(read).join('\n');
    const used = new Set(
        [...`${read(TOKENS)}\n${styles}`.matchAll(/var\((--[\w-]+)/gu)].flatMap(
            ([, name = '']) => name,
        ),
    );
    const drawn = new Set(PICTURES.flatMap((file) => coloursOf(read(file))));

    const unused = tokens.filter(([name, value]) => !used.has(name) && !drawn.has(value));
    expect(unused.map(([name]) => name)).toEqual([]);

    const known = new Set([...tokens.map(([name]) => name), ...declarationsOf(styles).keys()]);
    expect([...used].filter((name) => isOwn(name) && !known.has(name))).toEqual([]);
});

test('the boot in the menu is the boot of the logo', () => {
    const shapesOf = (file: string): string[] =>
        [...read(file).matchAll(/ d="([^"]+)"/gu)].map(([, shape = '']) => shape);
    const boot = shapesOf('tools/docs/src/css/boot.svg').slice(0, 3); // the last is what shows
    expect(boot).toHaveLength(3);
    // The logo draws the boot's outline twice: once more as the white edge below it.
    const inLogo = new Set(shapesOf(LOGO).filter((shape) => boot.includes(shape)));
    expect([...inLogo]).toEqual(boot);
});
