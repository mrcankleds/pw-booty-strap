import type { ThemeConfig } from '@docusaurus/preset-classic';

/** A theme for code blocks, as Docusaurus takes it. */
type TCodeTheme = NonNullable<NonNullable<ThemeConfig['prism']>['theme']>;

/**
 * The colours of code blocks, by the names in `src/css/tokens.css`, which gives them their values.
 */
export const CODE_THEME: TCodeTheme = {
    plain: { color: 'var(--text-primary)', backgroundColor: 'var(--bg-surface)' },
    styles: [
        { types: ['comment', 'prolog'], style: { color: 'var(--code-comment)' } },
        { types: ['punctuation', 'operator'], style: { color: 'var(--text-secondary)' } },
        { types: ['keyword', 'atrule', 'tag'], style: { color: 'var(--code-keyword)' } },
        { types: ['string', 'attr-value', 'regex'], style: { color: 'var(--code-string)' } },
        {
            types: ['function', 'class-name', 'property', 'attr-name', 'key'],
            style: { color: 'var(--code-function)' },
        },
        { types: ['number', 'boolean', 'constant'], style: { color: 'var(--code-number)' } },
    ],
};
