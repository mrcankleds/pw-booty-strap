import { ReflectionKind } from 'typedoc';
import type {
    DeclarationReflection,
    ParameterReflection,
    ReferenceReflection,
    Reflection,
    SignatureReflection,
    SomeType,
    TypeParameterReflection,
} from 'typedoc';
import type { MarkdownThemeContext } from 'typedoc-plugin-markdown';
import { inheritanceOf } from '../pages/index.ts';
import type { CodeBlocks, TFragmentKind } from './code-blocks.ts';
import { CommentWriter } from './comment-writer.ts';
import { descriptionTable, heading, joinBlocks, label } from './markdown.ts';
import { TypeWriter } from './type-writer.ts';

/** The code that shows how one signature is written. */
export type TSignatureCode = (signature: SignatureReflection, writer: TypeWriter) => string;

/** Whether a member is a property or an accessor, rather than a method. */
export const isProperty = (member: DeclarationReflection): boolean =>
    member.kindOf([ReflectionKind.Property, ReflectionKind.Accessor]);

/**
 * Names an export as it is used: `close()`, or `oauth2.password()` inside a namespace.
 *
 * @param item - A function, type or constant that shares a page.
 * @returns The heading text, without the kind.
 */
const nameOf = (item: DeclarationReflection): string => {
    const owner =
        item.parent?.kindOf(ReflectionKind.Namespace) === true ? `${item.parent.name}.` : '';
    return `${owner}${item.name}${item.kindOf(ReflectionKind.Function) ? '()' : ''}`;
};

/** Renders single exports and members: a heading, a code block, a description and links. */
export class EntryRenderer {
    /** Turns comments into Markdown. */
    public readonly comments: CommentWriter;
    /** Collects the page's code. */
    public readonly code: CodeBlocks;
    /** Resolves links and anchors for the current page. */
    private readonly context: MarkdownThemeContext;
    /** Exports that pass on a declaration from elsewhere. */
    private readonly aliases: readonly ReferenceReflection[];

    /**
     * Renders entries for one page.
     *
     * @param context - The page's theme context.
     * @param code - Collects the page's code.
     * @param aliases - Exports that pass on a declaration from elsewhere.
     */
    public constructor(
        context: MarkdownThemeContext,
        code: CodeBlocks,
        aliases: readonly ReferenceReflection[],
    ) {
        this.aliases = aliases;
        this.context = context;
        this.code = code;
        this.comments = new CommentWriter(context);
    }

    /**
     * Renders a property, accessor or method.
     *
     * @param member - The member of a class or interface.
     * @param level - The heading level.
     * @param options - Whether to leave out where an inherited member comes from.
     * @returns The entry.
     */
    public member(
        member: DeclarationReflection,
        level: number,
        options: { readonly hideInheritance?: boolean } = {},
    ): string {
        const writer = new TypeWriter();
        return joinBlocks([
            heading(level, memberTitle(member), this.anchor(member)),
            member.signatures
                ? this.calls(member.signatures, 'member', writer, (signature) =>
                      writer.memberSignature(member, signature),
                  )
                : joinBlocks([
                      this.code.add('member', writer.member(member)),
                      this.documentation(member.comment ?? member.getSignature?.comment),
                  ]),
            this.typeLinks(writer),
            options.hideInheritance === true ? '' : this.inheritedFrom(member),
        ]);
    }

    /**
     * Renders a function, type alias, interface or constant that shares the page.
     *
     * @param item - The export.
     * @param level - The heading level.
     * @returns The entry, with one nested entry for each interface member.
     */
    public item(item: DeclarationReflection, level: number): string {
        const title = joinBlocks([
            heading(level, nameOf(item), this.anchor(item)),
            this.otherNames(item),
        ]);
        if (item.kindOf(ReflectionKind.Interface)) {
            return joinBlocks([
                title,
                this.generics(item.typeParameters),
                this.documentation(item.comment),
                this.typeParameterTable(item.typeParameters),
                this.callForms(item),
                this.extends(item),
                ...(item.children ?? [])
                    .filter((child) => !child.kindOf(ReflectionKind.Constructor))
                    .map((child) => this.member(child, level + 1)),
            ]);
        }
        if (item.signatures) {
            const writer = new TypeWriter();
            return joinBlocks([
                title,
                this.functionCalls(item, writer),
                this.typeLinks(writer, item),
            ]);
        }
        const writer = new TypeWriter({ comments: true });
        return joinBlocks([
            title,
            this.code.add('statement', declarationOf(item, writer)),
            this.documentation(item.comment),
            this.typeParameterTable(item.typeParameters),
            this.typeLinks(writer, item),
        ]);
    }

    /**
     * Renders each way of calling a function.
     *
     * @param item - The function.
     * @param writer - Writes the code, and collects the types it names.
     * @returns Each signature above what it means.
     */
    public functionCalls(item: DeclarationReflection, writer: TypeWriter): string {
        return this.calls(
            item.signatures ?? [],
            'statement',
            writer,
            (signature) => `${writer.signature(signature, `function ${item.name}`)};`,
        );
    }

    /**
     * Renders overloads, each as its own code block above its description, parameters, return
     * value and example.
     *
     * @param signatures - The overloads.
     * @param kind - What the code is.
     * @param writer - Writes the code, and collects the types it names.
     * @param write - Writes one signature.
     * @returns The blocks.
     */
    public calls(
        signatures: readonly SignatureReflection[],
        kind: TFragmentKind,
        writer: TypeWriter,
        write: TSignatureCode,
    ): string {
        return joinBlocks(
            signatures.flatMap((signature, index) => [
                signatures.length > 1 ? label(`Overload ${String(index + 1)}`) : undefined,
                this.code.add(kind, write(signature, writer)),
                this.comments.description(signature.comment),
                this.parameterTable(signature.parameters),
                // A class's constructor repeats the type parameters of its class.
                signature.parent.kindOf(ReflectionKind.Constructor)
                    ? undefined
                    : this.typeParameterTable(signature.typeParameters),
                this.returns(signature),
                this.comments.notes(signature.comment),
                this.example(signature.comment),
            ]),
        );
    }

    /**
     * Renders an export's type parameters as a code block of their own.
     *
     * @param parameters - The type parameters, if there are any.
     * @returns The block, or nothing.
     */
    public generics(parameters: readonly TypeParameterReflection[] = []): string {
        return parameters.length > 0
            ? this.code.add('generics', new TypeWriter().typeParameters(parameters))
            : '';
    }

    /**
     * Renders what each parameter is for. Its type is in the code above the table.
     *
     * @param parameters - The parameters, if there are any.
     * @returns The labelled table, or nothing.
     */
    public parameterTable(parameters: readonly ParameterReflection[] = []): string {
        return this.table(
            'Parameters',
            parameters.map((parameter) => ({
                name: parameter.name,
                description: joinBlocks([
                    this.comments.description(parameter.comment),
                    parameter.defaultValue === undefined
                        ? undefined
                        : `Default: \`${parameter.defaultValue}\``,
                ]),
            })),
        );
    }

    /**
     * Renders what each type parameter is for. Its constraint is in the code above the table.
     *
     * @param parameters - The type parameters, if there are any.
     * @returns The labelled table, or nothing.
     */
    public typeParameterTable(parameters: readonly TypeParameterReflection[] = []): string {
        return this.table(
            'Type Parameters',
            parameters.map((parameter) => ({
                name: parameter.name,
                description: this.comments.description(parameter.comment),
            })),
        );
    }

    /**
     * Renders the types that an interface or class extends, as one plain link each.
     *
     * @param item - The class or interface.
     * @returns The line, or nothing.
     */
    public extends(item: DeclarationReflection): string {
        const names = (item.extendedTypes ?? []).map((type) => this.linkToType(type));
        return names.length > 0 ? `Extends ${names.join(' · ')}` : '';
    }

    /**
     * Renders links to the documented types that a piece of code names.
     *
     * @remarks
     * The page's own lead needs no link.
     *
     * @param writer - The writer that wrote the code.
     * @param except - The export being described, which needs no link to itself.
     * @returns The line, or nothing.
     */
    public typeLinks(writer: TypeWriter, except?: Reflection): string {
        const links = [...writer.references]
            .filter(
                (reference) =>
                    reference !== except &&
                    reference !== this.context.page.model &&
                    this.context.router.hasUrl(reference),
            )
            .map((reference) => `[${reference.name}](${this.context.urlTo(reference)})`);
        return links.length > 0 ? note(`Types: ${[...new Set(links)].join(' · ')}`) : '';
    }

    /**
     * Renders the examples under one label.
     *
     * @param comment - The comment, if there is one.
     * @returns The labelled examples, or nothing.
     */
    public example(comment: DeclarationReflection['comment']): string {
        const example = this.comments.tag(comment, '@example');
        return example && joinBlocks([label('Example'), example]);
    }

    /**
     * The id of a reflection's heading.
     *
     * @param reflection - The export or member.
     * @returns The id the router gave it.
     */
    public anchor(reflection: Reflection): string {
        return this.context.router.getAnchor(reflection) ?? '';
    }

    /** Names the other exports of the same declaration, such as `export type { A as B }`. */
    private otherNames(item: DeclarationReflection): string {
        const names = new Set(
            this.aliases
                .filter((alias) => alias.getTargetReflectionDeep() === item)
                .map((alias) => alias.name)
                .filter((name) => name !== item.name),
        );
        return names.size > 0
            ? `Also exported as ${[...names].map((name) => `\`${name}\``).join(' · ')}.`
            : '';
    }

    /**
     * Writes a comment's description and notes.
     *
     * @param comment - The comment, if there is one.
     * @returns The paragraphs.
     */
    public about(comment: DeclarationReflection['comment']): string {
        return joinBlocks([this.comments.description(comment), this.comments.notes(comment)]);
    }

    /** Renders the description, notes and examples of something without signatures. */
    private documentation(comment: DeclarationReflection['comment']): string {
        return joinBlocks([this.about(comment), this.example(comment)]);
    }

    /** Renders what a signature returns. The type is in the code above, so only the words. */
    private returns(signature: SignatureReflection): string {
        const description = this.comments.tag(signature.comment, '@returns');
        return description && joinBlocks([label('Returns'), description]);
    }

    /** Renders the ways to call or construct an interface that is also a function. */
    private callForms(item: DeclarationReflection): string {
        const writer = new TypeWriter();
        const constructor = item.children?.find((child) =>
            child.kindOf(ReflectionKind.Constructor),
        );
        const signatures = [...(item.signatures ?? []), ...(constructor?.signatures ?? [])];
        return signatures.length > 0
            ? joinBlocks([
                  this.calls(signatures, 'signature', writer, (signature) => {
                      const isNew = signature.kindOf(ReflectionKind.ConstructorSignature);
                      return `${writer.signature(signature, isNew ? 'new ' : '')};`;
                  }),
                  this.typeLinks(writer),
              ])
            : '';
    }

    /** Renders a table under a label, unless none of its rows says anything. */
    private table(title: string, rows: Parameters<typeof descriptionTable>[0]): string {
        return rows.some(({ description }) => description !== '')
            ? joinBlocks([label(title), descriptionTable(rows)])
            : '';
    }

    /** Renders where an inherited member is declared. */
    private inheritedFrom(member: DeclarationReflection): string {
        const source = originOf(member);
        const target = source?.reflection;
        // The model names the declaring type: the source says `Pick` for a picked member.
        const owner = target?.parent?.name ?? source?.name.split('.')[0];
        if (owner === undefined) {
            return '';
        }
        return target && this.context.router.hasUrl(target)
            ? `Inherited from [${owner}](${this.context.urlTo(target)})`
            : `Inherited from \`${owner}\``;
    }

    /** Links to a type by name alone, or names it as code when it is not documented here. */
    private linkToType(type: SomeType): string {
        return type.type === 'reference' &&
            type.reflection &&
            this.context.router.hasUrl(type.reflection)
            ? `[${type.name}](${this.context.urlTo(type.reflection)})`
            : `\`${new TypeWriter().type(type).replace(/"/g, "'")}\``;
    }
}

/** Marks a line as secondary to the text around it, so that the site can style it. */
const note = (markdown: string): string => `<small>${markdown}</small>`;

/** Follows an inherited member back to the class or interface that first declares it. */
function originOf(member: DeclarationReflection): DeclarationReflection['inheritedFrom'] {
    const source = inheritanceOf(member);
    const target = source?.reflection;
    const earlier = target?.isDeclaration() === true ? originOf(target) : undefined;
    return earlier?.reflection ? earlier : source;
}

/** Titles a member by name, as it is used: `close()`, or `Tooltip.forTrigger()` when static. */
function memberTitle(member: DeclarationReflection): string {
    const owner = member.flags.isStatic ? `${member.parent?.name ?? ''}.` : '';
    return `${owner}${member.name}${isProperty(member) ? '' : '()'}`;
}

/** Writes a type alias or constant as the statement that declares it. */
function declarationOf(item: DeclarationReflection, writer: TypeWriter): string {
    const type = item.type ? writer.type(item.type) : 'unknown';
    return item.kindOf(ReflectionKind.Variable)
        ? `const ${item.name}: ${type};`
        : `type ${item.name}${writer.typeParameters(item.typeParameters)} = ${type};`;
}
