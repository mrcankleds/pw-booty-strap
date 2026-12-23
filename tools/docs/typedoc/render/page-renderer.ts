import { ReflectionKind } from 'typedoc';
import type { DeclarationReflection } from 'typedoc';
import { SECTIONS } from '../pages/index.ts';
import type { IClassEntry, IReferencePage } from '../pages/index.ts';
import { ClassRenderer } from './class-renderer.ts';
import type { EntryRenderer } from './entry-renderer.ts';
import { SECTION_IDS, TYPE_GROUPS } from './ids.ts';
import { heading, joinBlocks, label } from './markdown.ts';
import { TypeWriter } from './type-writer.ts';

/** Exports that exist at run time, so they are not imported with `import type`. */
const VALUE_KINDS = [
    ReflectionKind.Class,
    ReflectionKind.Function,
    ReflectionKind.Variable,
    ReflectionKind.Namespace,
];

/** The kind of each group of types. */
const GROUP_KINDS: Readonly<Record<keyof typeof TYPE_GROUPS, ReflectionKind>> = {
    Interfaces: ReflectionKind.Interface,
    'Type Aliases': ReflectionKind.TypeAlias,
};

/** Whether a class is thrown rather than created, so it matters less than what throws it. */
const isError = (declaration: DeclarationReflection): boolean =>
    declaration.extendedTypes?.some(
        (type) => type.type === 'reference' && type.name.endsWith('Error'),
    ) === true;

/** Renders one page: the lead export, then everything that shares the page. */
export class PageRenderer {
    /** The page's exports. */
    private readonly page: IReferencePage;
    /** Renders single exports and members. */
    private readonly entries: EntryRenderer;

    /**
     * Prepares one page.
     *
     * @param page - The page's exports.
     * @param context - The page's theme context.
     * @param entries - Renders single exports and members.
     */
    public constructor(page: IReferencePage, entries: EntryRenderer) {
        this.page = page;
        this.entries = entries;
    }

    /**
     * Renders the page.
     *
     * @returns Markdown in which code blocks are still placeholders.
     */
    public render(): string {
        const { lead, classes, functions, constants, types, supporting } = this.page;
        const errors = classes.filter(({ declaration }) => isError(declaration));
        const others = classes.filter((entry) => !errors.includes(entry));
        // On a page of nothing but errors, they are simply its classes.
        const isAllErrors =
            !lead && [others, functions, constants, types].every((items) => items.length === 0);
        return joinBlocks([
            lead ? this.lead(lead) : this.subject(),
            this.section(
                'Classes',
                SECTION_IDS.classes,
                others.map((entry) => this.furtherClass(entry)),
            ),
            this.section(
                'Functions',
                SECTION_IDS.functions,
                functions.map((item) => this.entries.item(item, 3)),
            ),
            this.section(
                'Constants',
                SECTION_IDS.constants,
                constants.map((item) => this.entries.item(item, 3)),
            ),
            this.typeSection('Types', SECTION_IDS.types, types),
            this.typeSection('Supporting Types', SECTION_IDS.supporting, supporting),
            this.section(
                isAllErrors ? 'Classes' : 'Errors',
                isAllErrors ? SECTION_IDS.classes : SECTION_IDS.errors,
                errors.map((entry) => this.furtherClass(entry)),
            ),
        ]);
    }

    /** Renders the top of a page that covers several equal exports. */
    private subject(): string {
        const { label: title, introduction = '' } = this.page.definition;
        return joinBlocks([`# ${title}`, this.imports(), introduction]);
    }

    /** Renders the export the page is about. */
    private lead(lead: DeclarationReflection): string {
        const kind = ReflectionKind.singularString(lead.kind);
        const [signature, ...overloads] = lead.signatures ?? [];
        // A function with one signature is described by it. Overloads describe themselves.
        const comment = lead.comment ?? (overloads.length === 0 ? signature?.comment : undefined);
        const aboutAlone = this.isAboutAlone(lead);
        return joinBlocks([
            `# ${aboutAlone ? `${kind}: ${lead.name}` : this.page.definition.label}`,
            this.leadGenerics(lead, aboutAlone),
            this.imports(),
            this.entries.extends(lead),
            this.entries.about(comment) || this.page.definition.introduction,
            this.example(comment),
            this.body(lead),
        ]);
    }

    /**
     * Renders the lead's generics. Under a subject title, a function's generics would seem to
     * belong to the subject, so only its signature shows them.
     */
    private leadGenerics(lead: DeclarationReflection, aboutAlone: boolean): string {
        const [signature, ...overloads] = lead.signatures ?? [];
        if (overloads.length > 0 || (signature && !aboutAlone)) {
            return '';
        }
        return this.entries.generics(lead.typeParameters ?? signature?.typeParameters);
    }

    /**
     * Whether the page is about its lead and nothing of equal weight, so that the lead can title
     * it. Otherwise the title is the page's label, as in the sidebar.
     */
    private isAboutAlone(lead: DeclarationReflection): boolean {
        const { definition, classes, functions } = this.page;
        const peers = [...classes.map(({ declaration }) => declaration), ...functions].filter(
            (item) => !isError(item) && item.parent?.kindOf(ReflectionKind.Namespace) !== true,
        );
        const subject = definition.label.replace(/ /g, '').toLowerCase();
        return peers.length === 0 && subject === lead.name.toLowerCase();
    }

    /** Renders how the lead is used, according to its kind. */
    private body(lead: DeclarationReflection): string {
        const classes = new ClassRenderer(this.page, this.entries, { level: 2, prefix: '' });
        if (lead.kindOf(ReflectionKind.Class)) {
            return joinBlocks([
                classes.usage(lead),
                classes.options({ declaration: lead, options: this.page.options }),
                classes.members(lead),
            ]);
        }
        if (lead.kindOf(ReflectionKind.Interface)) {
            return joinBlocks([
                this.entries.typeParameterTable(lead.typeParameters),
                classes.members(lead),
            ]);
        }
        if (lead.kindOf(ReflectionKind.Namespace)) {
            return '';
        }
        const writer = new TypeWriter();
        const usage = lead.signatures
            ? this.call(lead, writer)
            : this.entries.code.add(
                  'statement',
                  `const ${lead.name}: ${lead.type ? writer.type(lead.type) : 'unknown'};`,
              );
        return joinBlocks([
            heading(2, 'Usage', SECTION_IDS.usage),
            usage,
            this.entries.typeLinks(writer, lead),
        ]);
    }

    /** Renders a lead function's signatures, without repeating what the top of the page says. */
    private call(lead: DeclarationReflection, writer: TypeWriter): string {
        const [signature, ...overloads] = lead.signatures ?? [];
        if (!signature || overloads.length > 0) {
            return this.entries.functionCalls(lead, writer);
        }
        const returns = this.entries.comments.tag(signature.comment, '@returns');
        return joinBlocks([
            this.entries.code.add(
                'statement',
                `${writer.signature(signature, `function ${lead.name}`)};`,
            ),
            this.entries.parameterTable(signature.parameters),
            this.entries.typeParameterTable(signature.typeParameters),
            returns && joinBlocks([label('Returns'), returns]),
        ]);
    }

    /** Renders a class that shares the page. */
    private furtherClass(entry: IClassEntry): string {
        const { declaration } = entry;
        const id = this.entries.anchor(declaration);
        const classes = new ClassRenderer(this.page, this.entries, {
            level: 4,
            prefix: `${id}-`,
        });
        return joinBlocks([
            heading(3, declaration.name, id),
            this.entries.generics(declaration.typeParameters),
            this.entries.extends(declaration),
            this.entries.about(declaration.comment),
            this.entries.example(declaration.comment),
            classes.usage(declaration),
            classes.options(entry),
            classes.members(declaration),
        ]);
    }

    /** Renders the lead's examples under a heading. */
    private example(comment: DeclarationReflection['comment']): string {
        const example = this.entries.comments.tag(comment, '@example');
        return example && joinBlocks([heading(2, 'Example', SECTION_IDS.example), example]);
    }

    /** Renders a section, unless it is empty. */
    private section(title: string, id: string, entries: readonly string[]): string {
        return entries.length > 0 ? joinBlocks([heading(2, title, id), ...entries]) : '';
    }

    /** Renders a section of types, divided by kind. */
    private typeSection(
        title: string,
        id: string,
        items: readonly DeclarationReflection[],
    ): string {
        const groups = (['Interfaces', 'Type Aliases'] as const).flatMap((group) => {
            const members = items.filter((item) => item.kindOf(GROUP_KINDS[group]));
            return members.length > 0
                ? [
                      heading(3, group, `${id}-${TYPE_GROUPS[group]}`),
                      ...members.map((item) => this.entries.item(item, 4)),
                  ]
                : [];
        });
        return this.section(title, id, groups);
    }

    /** Renders a line that imports what the page is about. */
    private imports(): string {
        const { definition, lead, classes, functions, constants, types } = this.page;
        const declarations = classes.map(({ declaration }) => declaration);
        const values = [
            lead,
            ...declarations.filter((item) => !isError(item)),
            ...functions,
            ...constants,
            ...declarations.filter(isError),
        ].filter(
            (item): item is DeclarationReflection =>
                item !== undefined &&
                item.kindOf(VALUE_KINDS) &&
                item.parent?.kindOf(ReflectionKind.Namespace) !== true,
        );
        const names = (values.length > 0 ? values : lead ? [lead] : types).map(({ name }) => name);
        const section = SECTIONS.find(({ module }) => module === definition.module);
        return names.length > 0
            ? this.entries.code.add(
                  'statement',
                  `import ${values.length > 0 ? '' : 'type '}{ ${names.join(', ')} } from '${section?.importPath ?? ''}';`,
              )
            : '';
    }
}
