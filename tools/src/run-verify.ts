import { join } from 'node:path';

import { MANIFEST_FILE, readManifest, TEMPLATE_FOLDER } from './manifest';
import { checkOwnedCopies, type OwnedCopiesEffects } from './owned-copies';
import { checkTemplateCopy, type TemplateCopyEffects } from './template-copy';
import { runSteps, type StepEffects, verifySteps } from './verify';

// bin/dev verify in this repository: the check that its owned files equal the
// template's, then the steps that the template's verify runs, then the
// template's verify in a copy of the template.

// What verify uses of the outside world.
export interface VerifyEffects extends StepEffects, OwnedCopiesEffects, TemplateCopyEffects {}

// Runs the checks in order, and stops at the first that fails. Returns the
// exit code: 0 when all passed. bun is the path of the Bun that runs bin/dev.
export async function runVerify(
  repositoryFolder: string,
  ownerFolder: string,
  bun: string,
  effects: VerifyEffects,
): Promise<number> {
  effects.out('== owned copies');
  const manifestPath = join(repositoryFolder, TEMPLATE_FOLDER, MANIFEST_FILE);
  const manifestText = await effects.readText(manifestPath);
  if (manifestText === undefined) {
    effects.err(`owned copies failed: ${TEMPLATE_FOLDER}/${MANIFEST_FILE} is missing`);
    return 1;
  }
  const read = readManifest(manifestText);
  if (read.kind === 'problem') {
    effects.err(`owned copies failed: ${TEMPLATE_FOLDER}/${read.message}`);
    return 1;
  }
  const problems = await checkOwnedCopies(repositoryFolder, read.manifest, effects);
  if (problems.length > 0) {
    for (const problem of problems) {
      effects.err(problem);
    }
    effects.err('owned copies failed');
    return 1;
  }
  const status = await runSteps(verifySteps(repositoryFolder, bun), effects);
  if (status !== 0) {
    return status;
  }
  effects.out('== template copy');
  return checkTemplateCopy(repositoryFolder, ownerFolder, read.manifest, effects);
}
