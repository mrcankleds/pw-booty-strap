// Bundles an OpenAPI document and its external references, within the download and size limits.

export { bundleFile, bundleUrl, collectExternalRefs } from './guarded.ts';
export { downloadText } from './download.ts';
export type { ISchemaCredential } from './budget.ts';
export { RefPolicyError } from './ref-policy-error.ts';
export { SchemaAccessError } from './SchemaAccessError.ts';
