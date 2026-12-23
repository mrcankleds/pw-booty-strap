import { Converter, ReflectionKind, TypeScript } from 'typedoc';
import type { Application, Context, Reflection, SomeType } from 'typedoc';
import { ExportedTypes } from './exported-types.ts';

/** The two ways TypeDoc asks for a type: from its source, or from the checker with its source. */
type TTypeArguments =
    | [node: TypeScript.TypeNode | undefined]
    | [type: TypeScript.Type, node?: TypeScript.TypeNode | undefined];

/** Whether what TypeDoc passed is a piece of source rather than a type from the checker. */
const isNode = (value: TypeScript.TypeNode | TypeScript.Type): value is TypeScript.TypeNode =>
    'kind' in value;

/**
 * Whether a type is exactly what its source says. It is not for a member inherited from a generic
 * class, whose source still names that class's own type parameters.
 */
const isAsWritten = (
    { checker }: Context,
    type: TypeScript.Type,
    node: TypeScript.TypeNode,
): boolean => {
    const written = checker.getTypeFromTypeNode(node);
    // An optional member's type gains `undefined`, which its source does not show.
    return written === type || written === checker.getNonNullableType(type);
};

/**
 * Whether a type parameter's source is part of the class or interface being documented. The source
 * of an inherited method may name type parameters that only its own class has.
 */
const isDeclaredHere = (
    context: Context,
    parameter: Reflection,
    declaration: TypeScript.TypeParameterDeclaration,
): boolean => {
    const owner = declaration.parent.parent;
    if (!TypeScript.isClassLike(owner) && !TypeScript.isInterfaceDeclaration(owner)) {
        return true;
    }
    let scope: Reflection | undefined = parameter.parent;
    while (scope && !scope.kindOf([ReflectionKind.Class, ReflectionKind.Interface])) {
        scope = scope.parent;
    }
    const symbol = scope && context.getSymbolFromReflection(scope);
    return symbol?.declarations?.includes(owner) === true;
};

/**
 * Makes TypeDoc show each type under the name its author gave it.
 *
 * @remarks
 * TypeDoc asks the type checker for the types of properties, parameters and return values. The
 * checker looks through an alias of an alias, so `TButtonDefinition` was documented as
 * `TRoleDefinition`, and `TAriaRole` as its 80 separate strings. A type that consumers cannot
 * import is still expanded, because its name would mean nothing to them.
 *
 * @param app - The TypeDoc application.
 */
export function keepSourceTypes(app: Application): void {
    const { converter } = app;
    const convertType = converter.convertType.bind(converter);
    const exported = new ExportedTypes(app.options.getValue('entryPoints').map(String));
    converter.convertType = (context: Context, ...[type, node]: TTypeArguments): SomeType => {
        if (!type || isNode(type)) {
            return convertType(context, type);
        }
        return node && isAsWritten(context, type, node) && exported.covers(context, node)
            ? convertType(context, node)
            : convertType(context, type, node);
    };
    converter.on(Converter.EVENT_CREATE_TYPE_PARAMETER, (context, parameter) => {
        const declaration = context
            .getSymbolFromReflection(parameter)
            ?.declarations?.find(TypeScript.isTypeParameterDeclaration);
        if (!declaration || !isDeclaredHere(context, parameter, declaration)) {
            return;
        }
        const scope = context.withScope(parameter);
        if (declaration.constraint && exported.covers(context, declaration.constraint)) {
            parameter.type = convertType(scope, declaration.constraint);
        }
        if (declaration.default && exported.covers(context, declaration.default)) {
            parameter.default = convertType(scope, declaration.default);
        }
    });
}
