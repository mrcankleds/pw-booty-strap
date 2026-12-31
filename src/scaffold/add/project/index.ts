// What the project has already, and what it lacks.

export { findExistingProject, slashed, type IExistingProject } from './existing-project.ts';
export {
    comparePackages,
    entriesOf,
    listedPackages,
    lowestVersion,
    packagesFor,
    type IOutdatedPackage,
} from './listed-packages.ts';
export { NOTHING } from './nothing.ts';
export { lintScript, ownConfig, scriptsFor } from './scripts.ts';
export { findTestsFolder, type ITestsFolder } from './tests-folder.ts';
