import type { DeclarationReflection } from 'typedoc';
import type { MarkdownThemeContext } from 'typedoc-plugin-markdown';
import type { IReferencePage, ISection } from '../pages/index.ts';
import { CommentWriter } from './comment-writer.ts';
import { heading, joinBlocks } from './markdown.mts';

/** Renders the pages that list other pages. */
export class IndexRenderer {
    /** Every concept page. */
    private readonly pages: readonly IReferencePage[];
    /** Resolves links for the index page. */
    private readonly context: MarkdownThemeContext;
    /** Turns comments into Markdown. */
    private readonly comments: CommentWriter;

    /**
     * Prepares one index page.
     *
     * @param pages - Every concept page.
     * @param context - The index page's theme context.
     */
    public constructor(pages: readonly IReferencePage[], context: MarkdownThemeContext) {
        this.pages = pages;
        this.context = context;
        this.comments = new CommentWriter(context);
    }

    /**
     * Renders the front page of the reference.
     *
     * @param sections - Each section with its module.
     * @returns The page.
     */
    public root(
        sections: readonly (ISection & { readonly model: DeclarationReflection })[],
    ): string {
        return joinBlocks([
            '# API Reference',
            sections
                .map(
                    ({ title, introduction, importPath, model }) =>
                        `- [${title}](${this.context.urlTo(model)}): ${introduction} Imported from \`${importPath}\`.`,
                )
                .join('\n'),
        ]);
    }

    /**
     * Renders a section's index, grouped like its sidebar category.
     *
     * @param section - The section.
     * @returns The page.
     */
    public section({ module, title, importPath, introduction }: ISection): string {
        const groups = new Map<string, string[]>();
        for (const page of this.pages.filter(({ definition }) => definition.module === module)) {
            const group = page.definition.section.slice(1).join(': ');
            const entry = `- [${page.definition.label}](${this.context.urlTo(page.model)}): ${this.summary(page)}`;
            groups.set(group, [...(groups.get(group) ?? []), entry]);
        }
        return joinBlocks([
            `# ${title}`,
            `${introduction} Import from \`${importPath}\`.`,
            ...[...groups].flatMap(([group, entries]) => [
                group === ''
                    ? undefined
                    : heading(2, group, group.toLowerCase().replace(/\W+/g, '-')),
                entries.join('\n'),
            ]),
        ]);
    }

    /** The first paragraph of what a page says about itself, on one line. */
    private summary({ definition, lead }: IReferencePage): string {
        const comment = lead?.comment ?? lead?.signatures?.[0]?.comment;
        const text = definition.introduction ?? this.comments.summary(comment);
        return text.split('\n\n')[0]?.replace(/\s*\n\s*/g, ' ') ?? '';
    }
}
