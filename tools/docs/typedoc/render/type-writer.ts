import { Comment, ReflectionKind, TypeContext } from 'typedoc';
import type {
    DeclarationReflection,
    MappedType,
    ParameterReflection,
    Reflection,
    ReflectionType,
    SignatureReflection,
    SomeType,
    TypeParameterReflection,
    TypeVisitor,
} from 'typedoc';

/** Names that can be written as a property key without quotes. */
const IDENTIFIER = /^[\w$]+$/;

/** Puts a mapped-type modifier in front of its keyword: `+` is the default, so it is left out. */
const mappedModifier = (sign: '+' | '-' | undefined, keyword: string): string =>
    sign === undefined ? '' : `${sign === '-' ? '-' : ''}${keyword}`;

/** The modifiers a reader needs to know about. `public` is the default, so it is left out. */
const memberModifiers = ({ flags }: Reflection): string =>
    [
        flags.isProtected && 'protected ',
        flags.isStatic && 'static ',
        flags.isAbstract && 'abstract ',
        flags.isReadonly && 'readonly ',
    ]
        .filter((modifier) => modifier !== false)
        .join('');

/** A property name as it is written in source. */
const propertyKey = (name: string): string =>
    IDENTIFIER.test(name) || name.startsWith('[') ? name : JSON.stringify(name);

/** What a member's declaration starts with: its modifiers and name. */
const memberStart = (member: DeclarationReflection): string =>
    `${memberModifiers(member)}${propertyKey(member.name)}${member.flags.isOptional ? '?' : ''}`;

/** Settings for a {@link TypeWriter}. */
export interface ITypeWriterOptions {
    /** Repeats the description of each member of an object type as a comment above it. */
    readonly comments?: boolean;
}

/**
 * Writes TypeDoc's models as plain TypeScript, and remembers which documented types it named.
 *
 * @remarks
 * The text is valid but unformatted: line breaks are left to Prettier. It never contains links.
 * {@link TypeWriter.references} lists what to link to beside the code instead.
 */
export class TypeWriter {
    /** The documented types named so far, each once, in order of appearance. */
    public readonly references = new Set<Reflection>();
    /** Whether member descriptions are repeated as comments. */
    private readonly comments: boolean;

    /** How each kind of type is written. */
    private readonly visitor: TypeVisitor<string> = {
        array: ({ elementType }) => `${this.type(elementType, TypeContext.arrayElement)}[]`,
        conditional: (type) =>
            [
                this.type(type.checkType, TypeContext.conditionalCheck),
                'extends',
                this.type(type.extendsType, TypeContext.conditionalExtends),
                '?',
                this.type(type.trueType, TypeContext.conditionalTrue),
                ':',
                this.type(type.falseType, TypeContext.conditionalFalse),
            ].join(' '),
        indexedAccess: ({ objectType, indexType }) =>
            `${this.type(objectType, TypeContext.indexedObject)}[${this.type(indexType, TypeContext.indexedIndex)}]`,
        inferred: ({ name, constraint }) =>
            `infer ${name}${constraint ? ` extends ${this.type(constraint, TypeContext.inferredConstraint)}` : ''}`,
        intersection: ({ types }) =>
            types.map((type) => this.type(type, TypeContext.intersectionElement)).join(' & '),
        intrinsic: ({ name }) => name,
        literal: (type) => type.toString(),
        mapped: (type) => this.mapped(type),
        namedTupleMember: ({ name, isOptional, element }) =>
            `${name}${isOptional ? '?' : ''}: ${this.type(element)}`,
        optional: ({ elementType }) => `${this.type(elementType, TypeContext.optionalElement)}?`,
        predicate: ({ asserts, name, targetType }) =>
            `${asserts ? 'asserts ' : ''}${name}${targetType ? ` is ${this.type(targetType, TypeContext.predicateTarget)}` : ''}`,
        query: ({ queryType }) => `typeof ${this.type(queryType, TypeContext.queryTypeTarget)}`,
        reference: (type) => {
            if (type.reflection && !type.refersToTypeParameter) {
                this.references.add(type.reflection);
            }
            const args = (type.typeArguments ?? []).map((argument) =>
                this.type(argument, TypeContext.referenceTypeArgument),
            );
            return `${type.name}${args.length > 0 ? `<${args.join(', ')}>` : ''}`;
        },
        reflection: (type) => this.objectOrFunction(type),
        rest: ({ elementType }) => `...${this.type(elementType, TypeContext.restElement)}`,
        templateLiteral: ({ head, tail }) =>
            `\`${head}${tail.map(([type, text]) => `\${${this.type(type, TypeContext.templateLiteralElement)}}${text}`).join('')}\``,
        tuple: ({ elements }) =>
            `[${elements.map((element) => this.type(element, TypeContext.tupleElement)).join(', ')}]`,
        typeOperator: ({ operator, target }) =>
            `${operator} ${this.type(target, TypeContext.typeOperatorTarget)}`,
        union: ({ types }) =>
            types.map((type) => this.type(type, TypeContext.unionElement)).join(' | '),
        unknown: ({ name }) => name,
    };

    /**
     * Starts with no references.
     *
     * @param options - What to include besides the types themselves.
     */
    public constructor(options: ITypeWriterOptions = {}) {
        this.comments = options.comments ?? false;
    }

    /**
     * Writes a type.
     *
     * @param type - The type.
     * @param context - Where the type appears, which decides whether it needs parentheses.
     * @returns The type as TypeScript.
     */
    public type(type: SomeType, context: TypeContext = TypeContext.none): string {
        const text = type.visit(this.visitor);
        return type.needsParenthesis(context) ? `(${text})` : text;
    }

    /**
     * Writes one type parameter with its constraint and default.
     *
     * @param parameter - The type parameter.
     * @returns The text between the angle brackets.
     */
    public typeParameter(parameter: TypeParameterReflection): string {
        return [
            parameter.flags.isConst ? 'const ' : '',
            parameter.varianceModifier ? `${parameter.varianceModifier} ` : '',
            parameter.name,
            parameter.type ? ` extends ${this.type(parameter.type)}` : '',
            parameter.default ? ` = ${this.type(parameter.default)}` : '',
        ].join('');
    }

    /**
     * Writes a list of type parameters.
     *
     * @param parameters - The type parameters, if there are any.
     * @returns The list in angle brackets, or an empty string.
     */
    public typeParameters(parameters: readonly TypeParameterReflection[] = []): string {
        return parameters.length > 0
            ? `<${parameters.map((parameter) => this.typeParameter(parameter)).join(', ')}>`
            : '';
    }

    /**
     * Writes a list of call parameters.
     *
     * @param parameters - The parameters, if there are any.
     * @returns The list in round brackets.
     */
    public parameters(parameters: readonly ParameterReflection[] = []): string {
        return `(${parameters.map((parameter) => this.parameter(parameter)).join(', ')})`;
    }

    /**
     * Writes a signature.
     *
     * @param signature - The call, constructor, index or accessor signature.
     * @param name - What comes before the type parameters, such as the method name.
     * @param separator - What comes before the return type.
     * @returns The signature, without a closing semicolon.
     */
    public signature(signature: SignatureReflection, name = '', separator = ': '): string {
        const returns = signature.type ? `${separator}${this.type(signature.type)}` : '';
        return `${name}${this.typeParameters(signature.typeParameters)}${this.parameters(signature.parameters)}${returns}`;
    }

    /**
     * Writes a member of a class, interface or object type.
     *
     * @param member - The property, accessor or method.
     * @returns The full declaration; one line for each overload.
     */
    public member(member: DeclarationReflection): string {
        const start = memberStart(member);
        if (member.kindOf(ReflectionKind.Accessor)) {
            return this.accessor(member);
        }
        if (member.signatures) {
            return member.signatures
                .map((signature) => this.memberSignature(member, signature))
                .join('\n');
        }
        return `${start}${member.type ? `: ${this.type(member.type)}` : ''};`;
    }

    /**
     * Writes one overload of a method.
     *
     * @param member - The method.
     * @param signature - The overload.
     * @returns The declaration.
     */
    public memberSignature(member: DeclarationReflection, signature: SignatureReflection): string {
        return `${this.signature(signature, memberStart(member))};`;
    }

    /** Writes the readable and writable halves of an accessor. */
    private accessor(member: DeclarationReflection): string {
        const { getSignature, setSignature } = member;
        const start = memberModifiers(member);
        return [
            getSignature && `${start}${this.signature(getSignature, `get ${member.name}`)};`,
            setSignature &&
                `${start}set ${member.name}${this.parameters(setSignature.parameters)};`,
        ]
            .filter((line) => line !== undefined)
            .join('\n');
    }

    /** Writes one call parameter. */
    private parameter(parameter: ParameterReflection): string {
        const { flags, defaultValue, name, type } = parameter;
        const optional = flags.isOptional || defaultValue !== undefined;
        return `${flags.isRest ? '...' : ''}${name}${optional ? '?' : ''}${type ? `: ${this.type(type)}` : ''}`;
    }

    /** Writes a mapped type. */
    private mapped(type: MappedType): string {
        const name = type.nameType ? ` as ${this.type(type.nameType, TypeContext.mappedName)}` : '';
        const source = this.type(type.parameterType, TypeContext.mappedParameter);
        const readonly = mappedModifier(type.readonlyModifier, 'readonly ');
        const optional = mappedModifier(type.optionalModifier, '?');
        const value = this.type(type.templateType, TypeContext.mappedTemplate);
        return `{ ${readonly}[${type.parameter} in ${source}${name}]${optional}: ${value} }`;
    }

    /** Writes an inline object type, or the arrow form of a type that is only a function. */
    private objectOrFunction({ declaration }: ReflectionType): string {
        const { children = [], signatures = [], indexSignatures = [] } = declaration;
        const [only] = signatures;
        const isFunction = children.length + indexSignatures.length === 0;
        if (only && signatures.length === 1 && isFunction) {
            return this.signature(only, callPrefix(only), ' => ');
        }
        const lines = [
            ...signatures.map(
                (signature) => `${this.signature(signature, callPrefix(signature))};`,
            ),
            ...indexSignatures.map((signature) => this.indexSignature(signature)),
            ...children.map((child) => `${this.commentAbove(child)}${this.member(child)}`),
        ];
        return lines.length > 0 ? `{\n${lines.join('\n')}\n}` : '{}';
    }

    /** Writes an index signature. */
    private indexSignature({ flags, parameters, type }: SignatureReflection): string {
        const key = (parameters ?? []).map((parameter) => this.parameter(parameter)).join(', ');
        return `${flags.isReadonly ? 'readonly ' : ''}[${key}]${type ? `: ${this.type(type)}` : ''};`;
    }

    /** Writes a member's description as a comment, when comments are wanted. */
    private commentAbove({ comment }: DeclarationReflection): string {
        if (!this.comments || !comment || comment.summary.length === 0) {
            return '';
        }
        const text = Comment.combineDisplayParts(comment.summary)
            .replace(/\{@link(?:code|plain)? ([^}]+)\}/g, '$1')
            .replace(/\s+/g, ' ');
        return `/** ${text.trim()} */\n`;
    }
}

/** What a signature starts with when it has no name. */
function callPrefix(signature: SignatureReflection): string {
    return signature.kindOf(ReflectionKind.ConstructorSignature) ? 'new ' : '';
}
