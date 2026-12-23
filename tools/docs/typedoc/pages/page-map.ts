import { DocumentReflection, ReflectionKind } from 'typedoc';
import type { DeclarationReflection, ProjectReflection, ReferenceReflection } from 'typedoc';
import { definePages } from './define-pages.ts';
import type { IPageDefinition } from './definitions.ts';

/** A class on a page, with the exported interface that describes what it accepts. */
export interface IClassEntry {
    /** The class. */
    readonly declaration: DeclarationReflection;
    /** Its options, when it takes them. */
    readonly options: DeclarationReflection | undefined;
}

/** A page definition matched to the exports it covers. */
export interface IReferencePage {
    /** What the page covers. */
    readonly definition: IPageDefinition;
    /** The model TypeDoc renders the page from: the lead export, or a stand-in document. */
    readonly model: DeclarationReflection | DocumentReflection;
    /** The export the page is about, when it has one. */
    readonly lead: DeclarationReflection | undefined;
    /** The options of the lead class. */
    readonly options: DeclarationReflection | undefined;
    /** Classes besides the lead. */
    readonly classes: readonly IClassEntry[];
    /** Functions besides the lead. */
    readonly functions: readonly DeclarationReflection[];
    /** Constants besides the lead. */
    readonly constants: readonly DeclarationReflection[];
    /** Types a consumer writes down. */
    readonly types: readonly DeclarationReflection[];
    /** Types that only connect other types. */
    readonly supporting: readonly DeclarationReflection[];
}

/** One name exported by one entry point. */
interface IExport {
    /** The entry point's module. */
    readonly module: DeclarationReflection;
    /** The exported name. */
    readonly name: string;
    /** The declaration behind it, which two entry points may share. */
    readonly target: DeclarationReflection;
}

/** Names of types that only connect other types, so a reader rarely writes them down. */
const PLUMBING =
    /^TAny\w+Config$|ConfigArgument$|DefinitionMaps$|^I\w+(?:Content|Control|Part)Locators$/;

/** The source file that declares an export, relative to the repository root. */
const sourceOf = (reflection: DeclarationReflection): string =>
    reflection.project.getSymbolIdFromReflection(reflection)?.packagePath ?? '';

/** Whether a page definition covers an export. */
const covers = (definition: IPageDefinition, { module, name, target }: IExport): boolean => {
    if (definition.module !== module.name) {
        return false;
    }
    const source = sourceOf(target);
    return (
        definition.lead === name ||
        definition.names?.includes(name) === true ||
        definition.sources?.some((entry) =>
            entry.endsWith('/') ? source.startsWith(entry) : source === entry,
        ) === true
    );
};

/** The declarations that a class implements or an interface extends. */
const declarationsOf = (types: DeclarationReflection['extendedTypes']): readonly unknown[] =>
    (types ?? []).map((type) => (type.type === 'reference' ? type.reflection : undefined));

/** Sorts the exports of one page into its lead, classes, functions, constants and types. */
const buildPage = (
    definition: IPageDefinition,
    module: DeclarationReflection,
    members: readonly DeclarationReflection[],
): IReferencePage => {
    const lead = members.find((member) => member.name === definition.lead);
    // A namespace's page shows what is inside it.
    const inside = lead?.kindOf(ReflectionKind.Namespace) === true ? (lead.children ?? []) : [];
    const rest = [...members.filter((member) => member !== lead), ...inside];
    const ofKind = (kind: ReflectionKind): DeclarationReflection[] =>
        rest.filter((member) => member.kindOf(kind));
    const optionsOf = (owner: DeclarationReflection): DeclarationReflection | undefined =>
        owner.kindOf(ReflectionKind.Class)
            ? members.find((member) => member.name === `I${owner.name}Config`)
            : undefined;
    const order = (member: DeclarationReflection): number =>
        definition.names?.indexOf(member.name) ?? 0;
    const options = lead && optionsOf(lead);
    const classes = ofKind(ReflectionKind.Class)
        .sort((left, right) => order(left) - order(right))
        .map((declaration) => ({ declaration, options: optionsOf(declaration) }));
    const allOptions = [options, ...classes.map((entry) => entry.options)];
    const allClasses = [lead, ...classes.map((entry) => entry.declaration)];
    // Contracts that a class already fulfils, and interfaces already listed under Options.
    const contracts = new Set([
        ...allClasses.flatMap((owner) => declarationsOf(owner?.implementedTypes)),
        ...allOptions.flatMap((owner) => declarationsOf(owner?.extendedTypes)),
    ]);
    const isSupporting = (member: DeclarationReflection): boolean =>
        PLUMBING.test(member.name) ||
        contracts.has(member) ||
        definition.supporting?.includes(member.name) === true;
    const types = ofKind(ReflectionKind.Interface | ReflectionKind.TypeAlias).filter(
        (member) => !allOptions.includes(member),
    );
    return {
        definition,
        model: lead ?? new DocumentReflection(definition.label, module, [], {}),
        lead,
        options,
        classes,
        functions: ofKind(ReflectionKind.Function),
        constants: ofKind(ReflectionKind.Variable),
        types: types.filter((member) => !isSupporting(member)),
        supporting: types.filter(isSupporting),
    };
};

/** Knows which page every export is on. */
export class PageMap {
    /** Every page, in sidebar order. */
    public readonly pages: readonly IReferencePage[];
    /** Exports that are on no page or two, and pages that list something not exported. */
    public readonly problems: readonly string[];
    /** Exports that one entry point passes on from another. */
    public readonly references: readonly ReferenceReflection[];
    /** The page each export was placed on. */
    private readonly pageByExport = new Map<unknown, IReferencePage>();

    /**
     * Places the project's exports on pages.
     *
     * @param project - The converted project, with one module per entry point.
     */
    public constructor(project: ProjectReflection) {
        const modules = project.getChildrenByKind(ReflectionKind.Module);
        const children = modules.flatMap((module) =>
            (module.children ?? []).map((child) => ({ module, child })),
        );
        this.references = children.flatMap(({ child }) => (child.isReference() ? [child] : []));
        const exports = children.flatMap(({ module, child }): IExport[] => {
            const target = child.isReference() ? child.getTargetReflectionDeep() : child;
            return target.isDeclaration() ? [{ module, name: child.name, target }] : [];
        });
        const problems: string[] = [];
        this.pages = definePages(exports.map(({ target }) => sourceOf(target))).flatMap(
            (definition) => {
                const module = modules.find(({ name }) => name === definition.module);
                const found = exports.filter((entry) => covers(definition, entry));
                const names = new Set(found.map(({ name }) => name));
                const listed = [definition.lead, ...(definition.names ?? [])];
                const missing = listed.filter((name) => name !== undefined && !names.has(name));
                problems.push(
                    ...missing.map(
                        (name) =>
                            `API page "${definition.path}" lists "${String(name)}", which "${definition.module}" does not export. Remove or rename it in tools/docs/typedoc/pages/.`,
                    ),
                );
                if (!module || missing.includes(definition.lead)) {
                    return [];
                }
                // Two names can pass on one declaration, which is listed once.
                const targets = [...new Set(found.map(({ target }) => target))];
                const page = buildPage(definition, module, targets);
                for (const { name, target } of found) {
                    const other = this.pageByExport.get(target);
                    if (other && other !== page) {
                        problems.push(
                            `"${name}" is on two API pages, "${other.definition.path}" and "${definition.path}". Keep it on one of them in tools/docs/typedoc/pages/.`,
                        );
                    }
                    this.pageByExport.set(target, page);
                }
                return [page];
            },
        );
        const unmapped = new Map(
            exports
                .filter(({ target }) => !this.pageByExport.has(target))
                .map((entry) => [entry.target, entry]),
        );
        problems.push(
            ...[...unmapped.values()].map(
                ({ module, name, target }) =>
                    `"${name}" (exported by "${module.name}", declared in ${sourceOf(target)}) is on no API page. Add its name to a page in tools/docs/typedoc/pages/.`,
            ),
        );
        this.problems = problems;
    }

    /**
     * Finds the page an export is on.
     *
     * @param reflection - The export.
     * @returns Its page, or `undefined` when it is on none.
     */
    public pageOf(reflection: unknown): IReferencePage | undefined {
        return this.pageByExport.get(reflection);
    }
}
