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
import { originOf } from '../pages/index.ts';
import type { CodeBlocks, TFragmentKind } from './code-blocks.ts';
import { CommentWriter } from './comment-writer.ts';
import { factList, heading, joinBlocks, label, nameList } from './markdown.mts';
import type { IFact } from './markdown.mts';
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
        const more = (): readonly IFact[] => [
            this.types(writer),
            ...(options.hideInheritance === true ? [] : [this.inheritedFrom(member)]),
        ];
        return joinBlocks([
            heading(level, memberTitle(member), this.anchor(member)),
            member.signatures
                ? this.calls(
                      member.signatures,
                      'member',
                      writer,
                      (signature) => writer.memberSignature(member, signature),
                      more,
                  )
                : joinBlocks([
                      this.code.add('member', writer.member(member)),
                      this.documentation(member.comment ?? member.getSignature?.comment, more()),
                  ]),
        ]);
    }

    /**
     * Names the members that a class inherits, below the class that describes them. Their entries are
     * there and are not repeated.
     *
     * @param members - The inherited methods or properties.
     * @returns One fact for each class, or nothing.
     */
    public inherited(members: readonly DeclarationReflection[]): string {
        const links = new Map<string, string[]>();
        for (const member of members) {
            const owner = originOf(member)?.reflection?.parent?.name ?? '';
            const link = `[${memberTitle(member)}](${this.context.urlTo(member)})`;
            links.set(owner, [...(links.get(owner) ?? []), link]);
        }
        return factList(
            [...links].map(([title, names]) => ({ title, content: names.join(' · ') })),
        );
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
                this.documentation(item.comment, [this.typeParameters(item.typeParameters)]),
                this.callForms(item),
                this.extends(item),
                ...(item.children ?? [])
                    .filter((child) => !child.kindOf(ReflectionKind.Constructor))
                    .map((child) => this.member(child, level + 1)),
            ]);
        }
        if (item.signatures) {
            const writer = new TypeWriter();
            return joinBlocks([title, this.functionCalls(item, writer)]);
        }
        const writer = new TypeWriter({ comments: true });
        return joinBlocks([
            title,
            this.code.add('statement', declarationOf(item, writer)),
            this.documentation(item.comment, [
                this.typeParameters(item.typeParameters),
                this.types(writer, item),
            ]),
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
            () => [this.types(writer, item)],
        );
    }

    /**
     * Renders overloads, each as its own code block above its facts and example.
     *
     * @param signatures - The overloads.
     * @param kind - What the code is.
     * @param writer - Writes the code, and collects the types it names.
     * @param write - Writes one signature.
     * @param more - Facts about all the overloads. It is called once every signature is written.
     * @returns The blocks.
     */
    public calls(
        signatures: readonly SignatureReflection[],
        kind: TFragmentKind,
        writer: TypeWriter,
        write: TSignatureCode,
        more: () => readonly IFact[],
    ): string {
        const isOverloaded = signatures.length > 1;
        const blocks = signatures.flatMap((signature, index) => [
            isOverloaded ? label(`Overload ${String(index + 1)}`) : undefined,
            this.code.add(kind, write(signature, writer)),
            factList([
                ...this.comments.descriptionFacts(signature.comment),
                ...this.signatureFacts(signature),
                ...this.comments.notes(signature.comment),
                ...(isOverloaded ? [] : more()),
            ]),
            this.example(signature.comment),
        ]);
        return joinBlocks([...blocks, isOverloaded ? factList(more()) : undefined]);
    }

    /**
     * Collects what a signature takes and returns.
     *
     * @param signature - One way of calling a function, method or constructor.
     * @returns The parameters, type parameters and return value.
     */
    public signatureFacts(signature: SignatureReflection): readonly IFact[] {
        return [
            this.parameters(signature.parameters),
            // A class's constructor repeats the type parameters of its class.
            ...(signature.parent.kindOf(ReflectionKind.Constructor)
                ? []
                : [this.typeParameters(signature.typeParameters)]),
            // The type is in the code above, so only the words.
            { title: 'Returns', content: this.comments.tag(signature.comment, '@returns') },
        ];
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
     * Says what each type parameter is for. Its constraint is in the code above.
     *
     * @param parameters - The type parameters, if there are any.
     * @returns The fact, which is empty when none has a description.
     */
    public typeParameters(parameters: readonly TypeParameterReflection[] = []): IFact {
        return {
            title: 'Type Parameters',
            content: nameList(
                parameters.map((parameter) => ({
                    name: parameter.name,
                    description: this.comments.description(parameter.comment),
                })),
            ),
        };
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
     * Links to the documented types that a piece of code names.
     *
     * @remarks
     * The page's own lead needs no link.
     *
     * @param writer - The writer that wrote the code.
     * @param except - The export being described, which needs no link to itself.
     * @returns The fact, which is empty when there is nothing to link to.
     */
    public types(writer: TypeWriter, except?: Reflection): IFact {
        const links = [...writer.references]
            .filter(
                (reference) =>
                    reference !== except &&
                    reference !== this.context.page.model &&
                    this.context.router.hasUrl(reference),
            )
            .map((reference) => `[${reference.name}](${this.context.urlTo(reference)})`);
        return { title: 'Types', content: [...new Set(links)].join(' · ') };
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
     * Introduces a page, or a class that shares one: its description as text, then its facts.
     *
     * @param comment - The comment, if there is one.
     * @returns The paragraphs, then the list.
     */
    public about(comment: DeclarationReflection['comment']): string {
        return joinBlocks([
            this.comments.description(comment),
            factList(this.comments.notes(comment)),
        ]);
    }

    /** Renders the facts and examples of something without signatures. */
    private documentation(
        comment: DeclarationReflection['comment'],
        more: readonly IFact[],
    ): string {
        return joinBlocks([
            factList([
                ...this.comments.descriptionFacts(comment),
                ...this.comments.notes(comment),
                ...more,
            ]),
            this.example(comment),
        ]);
    }

    /** Says what each parameter is for. Its type is in the code above. */
    private parameters(parameters: readonly ParameterReflection[] = []): IFact {
        return {
            title: 'Parameters',
            content: nameList(
                parameters.map((parameter) => ({
                    name: parameter.name,
                    description: joinBlocks([
                        this.comments.description(parameter.comment),
                        parameter.defaultValue === undefined
                            ? undefined
                            : `Default: \`${parameter.defaultValue}\``,
                    ]),
                })),
            ),
        };
    }

    /** Renders the ways to call or construct an interface that is also a function. */
    private callForms(item: DeclarationReflection): string {
        const writer = new TypeWriter();
        const constructor = item.children?.find((child) =>
            child.kindOf(ReflectionKind.Constructor),
        );
        const signatures = [...(item.signatures ?? []), ...(constructor?.signatures ?? [])];
        return signatures.length > 0
            ? this.calls(
                  signatures,
                  'signature',
                  writer,
                  (signature) => {
                      const isNew = signature.kindOf(ReflectionKind.ConstructorSignature);
                      return `${writer.signature(signature, isNew ? 'new ' : '')};`;
                  },
                  () => [this.types(writer)],
              )
            : '';
    }

    /** Says where an inherited member is declared. The fact is empty for a member of its own. */
    private inheritedFrom(member: DeclarationReflection): IFact {
        const title = 'Inherited From';
        const source = originOf(member);
        const target = source?.reflection;
        // The model names the declaring type: the source says `Pick` for a picked member.
        const owner = target?.parent?.name ?? source?.name.split('.')[0];
        if (owner === undefined) {
            return { title, content: '' };
        }
        return target && this.context.router.hasUrl(target)
            ? { title, content: `[${owner}](${this.context.urlTo(target)})` }
            : { title, content: `\`${owner}\`` };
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

/** Titles a member by name, as it is used: `close()`, or `Tooltip.forTrigger()` when static. */
function memberTitle(member: DeclarationReflection): string {
    const owner = member.flags.isStatic ? `${member.parent?.name ?? ''}.` : '';
    return `${owner}${member.name}${isProperty(member) ? '' : '()'}`;
}

/** Writes a type alias or constant as the statement that declares it. */
function declarationOf(item: DeclarationReflection, writer: TypeWriter): string {
    const type = item.type ? writer.type(item.type) : 'unknown';
    return item.kindOf(ReflectionKind.Variable)
        ? `declare const ${item.name}: ${type};`
        : `type ${item.name}${writer.typeParameters(item.typeParameters)} = ${type};`;
}
