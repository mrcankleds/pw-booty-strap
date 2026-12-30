// Changes to a document, so that the rest of the generator and hey-api can read all of it.

export { describeFiles, describeForms } from './files-and-forms.ts';
export { patchQueryStyles, patchSchemas, WHOLE_NUMBER_FORMAT } from './hey-api-patches.ts';
export { dropOtherMethods, dropQueryStrings, inlineMediaTypeRefs } from './openapi-32.ts';
export { moveStreams } from './streams.ts';
