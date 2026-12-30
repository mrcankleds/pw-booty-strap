// Adds a skill for AI assistants to an existing project.

import path from 'node:path';
import { instructionFiles, type IAiSettings } from '../ai/index.ts';
import { exists } from '../scaffold.ts';
import { OWN_PACKAGE_NAME, ownManifest, renderSkills, type TOptionalLayer } from '../templates.ts';
import type { IAdditionPlace, TPartialAddition } from './add.ts';
import { slashed } from './existing-project.ts';
import { comparePackages } from './listed-packages.ts';

/** What to add to instructions that a project has already. */
const INSTRUCTION = 'For Playwright tests, use the pw-booty-strap skill.';

/**
 * Finds the instructions for assistants that a project has. They stay as they are.
 *
 * @param place - The project.
 * @param settings - What the skill is written for.
 * @returns Their paths from the project, with forward slashes.
 * @throws Any file system error other than "not found".
 */
async function existingInstructions(
    place: IAdditionPlace,
    settings: IAiSettings,
): Promise<readonly string[]> {
    const { targetDir, project } = place;
    const files = [...new Set([targetDir, project.manifestDir])].flatMap((folder) =>
        instructionFiles(settings).map((name) => path.join(folder, name)),
    );
    const found = await Promise.all(files.map(async (file) => await exists(file)));
    return files
        .filter((_file, index) => found[index] === true)
        .map((file) => slashed(path.relative(targetDir, file)));
}

/**
 * Works out what `add ai` does in a project.
 *
 * @param place - The project.
 * @param settings - What the skill is written for.
 * @param layers - The layers that are added too. They bring this package themselves.
 * @returns The skill, the packages that it is about, and what to know.
 * @throws Any file system error other than "not found".
 *
 * @internal
 */
export async function planAi(
    place: IAdditionPlace,
    settings: IAiSettings,
    layers: readonly TOptionalLayer[],
): Promise<TPartialAddition> {
    const { version, playwrightRange } = await ownManifest();
    const instructions = await existingInstructions(place, settings);
    const packages =
        layers.length > 0
            ? []
            : ([
                  [OWN_PACKAGE_NAME, `^${version}`],
                  ['@playwright/test', playwrightRange],
              ] as const);
    return {
        files: await renderSkills(place.options),
        ...comparePackages(packages, place.project.manifest),
        scripts: [],
        scriptsToRun: [],
        notes: [
            [
                'Start your AI assistant again, in this folder, so that it finds the skill.',
                'Commit the skill, and everyone on your team has it.',
            ],
            ...(instructions.length === 0
                ? []
                : [
                      [
                          `Your ${instructions.join(' and ')} ${instructions.length === 1 ? 'stays as it is' : 'stay as they are'}. To make sure that the skill is used, add this line there:`,
                          `  ${INSTRUCTION}`,
                      ],
                  ]),
        ],
    };
}
