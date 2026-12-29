import { ReflectionKind } from 'typedoc';
import type { DeclarationReflection, SignatureReflection } from 'typedoc';
import { inheritanceOf, isInheritedOn } from '../pages/index.ts';
import type { IClassEntry, IReferencePage } from '../pages/index.ts';
import { isProperty } from './entry-renderer.ts';
import type { EntryRenderer } from './entry-renderer.ts';
import { SECTION_IDS } from './ids.ts';
import { factList, heading, joinBlocks } from './markdown.mts';
import { TypeWriter } from './type-writer.ts';

/** Where a class's sections sit on its page. */
export interface IClassPlacement {
    /** The heading level of Usage, Options, Methods and Properties. */
    readonly level: number;
    /** What comes before each section's id, so that two classes do not share one. */
    readonly prefix: string;
}

/** Renders the usage, options and members of one class or interface. */
export class ClassRenderer {
    /** The page the class is on. */
    private readonly page: IReferencePage;
    /** Renders single members. */
    private readonly entries: EntryRenderer;
    /** Where the sections sit. */
    private readonly placement: IClassPlacement;

    /**
     * Prepares one class.
     *
     * @param page - The page the class is on.
     * @param entries - Renders single members.
     * @param placement - Where the sections sit.
     */
    public constructor(page: IReferencePage, entries: EntryRenderer, placement: IClassPlacement) {
        this.page = page;
        this.entries = entries;
        this.placement = placement;
    }

    /**
     * Renders how to create an instance of a class, or to call its constructor from a subclass.
     *
     * @param owner - The class.
     * @returns The section, or nothing when the constructor cannot be called.
     */
    public usage(owner: DeclarationReflection): string {
        const constructor = owner.children?.find((child) =>
            child.kindOf(ReflectionKind.Constructor),
        );
        const signatures = constructor?.signatures ?? [];
        if (!constructor || signatures.length === 0 || constructor.flags.isPrivate) {
            return '';
        }
        const writer = new TypeWriter();
        const isNew = !owner.flags.isAbstract && !constructor.flags.isProtected;
        const start = constructor.flags.isProtected ? 'protected constructor' : 'constructor';
        const write = (signature: SignatureReflection): string =>
            `${isNew ? `new ${owner.name}` : start}${writer.parameters(signature.parameters)};`;
        return joinBlocks([
            this.title('Usage', SECTION_IDS.usage),
            this.entries.calls(signatures, isNew ? 'constructor' : 'member', writer, write, () => [
                this.entries.typeParameters(owner.typeParameters),
                this.entries.types(writer, owner),
            ]),
        ]);
    }

    /**
     * Renders each option a class accepts, required ones first.
     *
     * @param entry - The class and its options.
     * @returns The section, or nothing.
     */
    public options({ options }: IClassEntry): string {
        if (!options) {
            return '';
        }
        const members = options.children ?? [];
        const required = members.filter(({ flags }) => !flags.isOptional);
        const optional = members.filter(({ flags }) => flags.isOptional);
        const writer = new TypeWriter();
        return joinBlocks([
            this.title('Options', SECTION_IDS.options),
            this.entries.comments.description(options.comment),
            this.entries.code.add(
                'interface',
                `interface ${options.name}${writer.typeParameters(options.typeParameters)}`,
            ),
            factList([
                this.entries.typeParameters(options.typeParameters),
                this.entries.types(writer, options),
            ]),
            ...[...required, ...optional].map((member) =>
                this.entries.member(member, this.placement.level + 1, { hideInheritance: true }),
            ),
        ]);
    }

    /**
     * Renders the methods, then the properties.
     *
     * @param owner - The class or interface.
     * @returns The two sections.
     */
    public members(owner: DeclarationReflection): string {
        const members = (owner.children ?? []).filter(
            (child) =>
                !child.kindOf(ReflectionKind.Constructor) &&
                (!inheritanceOf(child) || isInheritedOn(child, this.page)),
        );
        const properties = members.filter(isProperty);
        const methods = members.filter((member) => !isProperty(member));
        return joinBlocks([
            this.group('Methods', 'methods', 'inheritedMethods', methods),
            this.group('Properties', 'properties', 'inheritedProperties', properties),
        ]);
    }

    /** Renders one kind of member: the class's own, then links to the inherited ones. */
    private group(
        title: 'Methods' | 'Properties',
        id: 'methods' | 'properties',
        inheritedId: 'inheritedMethods' | 'inheritedProperties',
        members: readonly DeclarationReflection[],
    ): string {
        const declared = members.filter((member) => !inheritanceOf(member));
        // Static members usually create the instance that the rest belong to.
        const own = [
            ...declared.filter(({ flags }) => flags.isStatic),
            ...declared.filter(({ flags }) => !flags.isStatic),
        ];
        const inherited = members.filter((member) => inheritanceOf(member));
        const { level } = this.placement;
        return joinBlocks([
            members.length > 0 ? this.title(title, SECTION_IDS[id]) : undefined,
            ...own.map((member) => this.entries.member(member, level + 1)),
            inherited.length > 0
                ? heading(
                      level + 1,
                      `Inherited ${title}`,
                      `${this.placement.prefix}${SECTION_IDS[inheritedId]}`,
                  )
                : undefined,
            this.entries.inherited(inherited),
        ]);
    }

    /** Writes a section's heading. */
    private title(text: string, id: string): string {
        return heading(this.placement.level, text, `${this.placement.prefix}${id}`);
    }
}
