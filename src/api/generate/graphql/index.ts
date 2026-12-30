// Everything about GraphQL that generation needs. It imports `graphql`, an optional package, so it is
// loaded only for a project that has such an API.

export { generateGraphql } from './generate-graphql.ts';
export { loadGraphql } from './load-schema.ts';
