import { loadManifest } from './manifest';
import { runSync, type SyncEffects, type SyncPlaces } from './run-sync';
import { checkTemplateCopy, type TemplateCopyEffects } from './template-copy';
import { runSteps, type StepEffects, verifySteps } from './verify';

// bin/dev verify in this repository: sync --check on itself, which is a
// project of the template, then the steps that the template's verify runs,
// then the template's verify in a copy of the template.

// What verify uses of the outside world.
export interface VerifyEffects extends StepEffects, SyncEffects, TemplateCopyEffects {}

// Runs the checks in order, and stops at the first that fails. Returns the
// exit code: 0 when all passed.
export async function runVerify(places: SyncPlaces, effects: VerifyEffects): Promise<number> {
  effects.out('== sync --check');
  const check = await runSync(
    places,
    { paths: [places.repositoryFolder], only: undefined, check: true },
    effects,
  );
  if (check !== 0) {
    effects.err('sync --check failed');
    return check;
  }
  const read = await loadManifest(places.repositoryFolder, effects.readText);
  if (read.kind === 'problem') {
    effects.err(`template copy failed: ${read.message}`);
    return 1;
  }
  const status = await runSteps(verifySteps(places.repositoryFolder, places.bun), effects);
  if (status !== 0) {
    return status;
  }
  effects.out('== template copy');
  return checkTemplateCopy(places.repositoryFolder, places.ownerFolder, read.manifest, effects);
}
