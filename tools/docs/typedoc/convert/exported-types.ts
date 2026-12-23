import { TypeScript } from 'typedoc';
import type { Context } from 'typedoc';

/** Knows which types a consumer can import, so that no page names one they cannot. */
export class ExportedTypes {
    /** The files behind the package's entry points. */
    private readonly entryPoints: readonly string[];
    /** The exported symbols, once a program has been read. */
    private symbols: ReadonlySet<TypeScript.Symbol> | undefined;

    /**
     * Prepares to read the entry points' exports.
     *
     * @param entryPoints - The files behind the package's entry points.
     */
    public constructor(entryPoints: readonly string[]) {
        this.entryPoints = entryPoints;
    }

    /**
     * Whether a piece of source names only types that are exported or come from a dependency.
     *
     * @param context - The conversion in progress.
     * @param node - The source of a type.
     * @returns `false` when it names a type private to this package.
     */
    public covers(context: Context, node: TypeScript.Node): boolean {
        if (TypeScript.isTypeReferenceNode(node) && !this.isPublic(context, node)) {
            return false;
        }
        return TypeScript.forEachChild(node, (child) => !this.covers(context, child)) !== true;
    }

    /** Whether the type that a reference names is exported, or is not this package's own. */
    private isPublic(context: Context, { typeName }: TypeScript.TypeReferenceNode): boolean {
        const { checker, program } = context;
        const found = checker.getSymbolAtLocation(typeName);
        const symbol = found && context.resolveAliasedSymbol(found);
        const file = symbol?.declarations?.[0]?.getSourceFile();
        if (!symbol || !file || symbol.flags & TypeScript.SymbolFlags.TypeParameter) {
            return true;
        }
        const isDependency =
            program.isSourceFileFromExternalLibrary(file) || file.isDeclarationFile;
        return isDependency || this.exportsOf(context).has(symbol);
    }

    /** Reads the exports of every entry point, once. */
    private exportsOf(context: Context): ReadonlySet<TypeScript.Symbol> {
        const { checker, program } = context;
        this.symbols ??= new Set(
            this.entryPoints
                .map((path) => program.getSourceFile(path))
                .map((file) => file && checker.getSymbolAtLocation(file))
                .flatMap((module) => (module ? checker.getExportsOfModule(module) : []))
                .map((symbol) => context.resolveAliasedSymbol(symbol)),
        );
        return this.symbols;
    }
}
