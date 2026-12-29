import { translateTagName } from 'typedoc';
import type { Comment, CommentDisplayPart, TagString } from 'typedoc';
import type { MarkdownThemeContext } from 'typedoc-plugin-markdown';
import { joinBlocks } from './markdown.mts';
import type { IFact } from './markdown.mts';

/** Tags that have a place of their own in an entry, or that readers do not need. */
const PLACED_TAGS: ReadonlySet<TagString> = new Set<TagString>([
    '@defaultValue',
    '@example',
    '@param',
    '@remarks',
    '@returns',
    '@typeParam',
]);

/** Turns TSDoc comments into Markdown, with links resolved for the current page. */
export class CommentWriter {
    /** Resolves `{@link}` tags. */
    private readonly context: MarkdownThemeContext;

    /**
     * Writes comments for one page.
     *
     * @param context - The page's theme context.
     */
    public constructor(context: MarkdownThemeContext) {
        this.context = context;
    }

    /**
     * Writes the summary, the default value and the remarks as text, for the top of a page or
     * section. An entry has them as facts instead.
     *
     * @param comment - The comment, if there is one.
     * @returns The description as paragraphs.
     */
    public description(comment: Comment | undefined): string {
        const fallback = this.tag(comment, '@defaultValue');
        return joinBlocks([
            this.parts(comment?.summary),
            fallback && `Default: ${fallback}`,
            this.tag(comment, '@remarks'),
        ]);
    }

    /**
     * Writes the summary, the default value and the remarks as one fact each.
     *
     * @param comment - The comment, if there is one.
     * @returns The facts. One is empty when the comment does not say it.
     */
    public descriptionFacts(comment: Comment | undefined): readonly IFact[] {
        return [
            { title: 'Description', content: this.summary(comment) },
            { title: 'Default', content: this.tag(comment, '@defaultValue') },
            { title: 'Remarks', content: this.tag(comment, '@remarks') },
        ];
    }

    /**
     * Writes the summary alone.
     *
     * @param comment - The comment, if there is one.
     * @returns The first part of the comment.
     */
    public summary(comment: Comment | undefined): string {
        return this.parts(comment?.summary);
    }

    /**
     * Writes the tags without a place of their own, such as `@throws`, as one fact each.
     *
     * @param comment - The comment, if there is one.
     * @returns The facts.
     */
    public notes(comment: Comment | undefined): readonly IFact[] {
        const tags = comment?.blockTags.filter(({ tag }) => !PLACED_TAGS.has(tag)) ?? [];
        return tags.map(({ tag, content }) => ({
            title: translateTagName(tag),
            content: this.parts(content),
        }));
    }

    /**
     * Writes the content of every tag of one kind.
     *
     * @param comment - The comment, if there is one.
     * @param tag - The tag, such as `@returns`.
     * @returns The content, without the tag's name.
     */
    public tag(comment: Comment | undefined, tag: TagString): string {
        return joinBlocks((comment?.getTags(tag) ?? []).map(({ content }) => this.parts(content)));
    }

    /** Writes comment text, code and links. */
    private parts(parts: readonly CommentDisplayPart[] = []): string {
        return this.context.helpers.getCommentParts(withoutLinkRuns(parts)).trim();
    }
}

/** Text that only separates one item of a list from the next. */
const SEPARATOR = /^[\s,&|]*$/;

/** Whether a part is a `{@link}` tag. */
const isLink = (part: CommentDisplayPart | undefined): boolean =>
    part?.kind === 'inline-tag' && part.tag.startsWith('@link');

/**
 * Writes a run of links, such as `{@link a}, {@link b}`, as plain code: a row of links reads as
 * one long link. A single link, or links with words between them, stay as they are.
 */
const withoutLinkRuns = (parts: readonly CommentDisplayPart[]): CommentDisplayPart[] => {
    const isBeside = (index: number, step: -1 | 1): boolean => {
        const next = parts[index + step];
        return (
            isLink(next) ||
            (next !== undefined && SEPARATOR.test(next.text) && isLink(parts[index + 2 * step]))
        );
    };
    return parts.map((part, index) =>
        isLink(part) && (isBeside(index, -1) || isBeside(index, 1))
            ? { kind: 'code', text: `\`${part.text}\`` }
            : part,
    );
};
