// Records what tests create and deletes it afterwards.

export { createdIdentifier, identifierOf, removalOf } from './creations.ts';
export { CLEAN_UP_TIMEOUT } from './leftovers.ts';
export { trackPages } from './page-creations.ts';
export {
    cleanUpFixture,
    markTest,
    observerOf,
    runSession,
    type ICleanUpSession,
} from './session.ts';
export { lockValue } from './value-lock.ts';
