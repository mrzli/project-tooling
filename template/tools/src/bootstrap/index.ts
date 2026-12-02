// Copied from mrzli/project-tooling by its sync. Edit it there.
// The start-up of bin/dev, which src/dev.ts runs before the project's
// commands: it finds the owner folder, links and installs the tools'
// packages, and starts again after an install. It imports nothing from the
// tools' packages or from the project's code.
export type { DevInput, DevOutput } from './dev-input';
export { couldNotStart, exitCode, installEffects, runInherited, runStepCaptured } from './effects';
export { ensureToolPackages } from './install';
export { ensureNever } from './never';
export { findOwnerFolder } from './owner-folder';
export type { Step } from './steps';
export { isRestarted, RESTART_VARIABLE, restartEnvironment, startAction } from './start';
