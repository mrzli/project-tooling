import { describe, expect, it } from 'bun:test';

import {
  depsCommitMessage,
  depsReportLines,
  depsSummaryLine,
  fillName,
  isRegistrySpec,
  packageName,
  pinChanges,
  readPins,
  resolutionManifest,
  unfillName,
  withPins,
} from '../src/update-deps';

const packageText = JSON.stringify({
  name: '{{name}}-tooling',
  dependencies: { cli: 'link:.links/mrzli-jslib/cli' },
  devDependencies: { oxlint: '1.0.0', typescript: '7.0.0', local: 'link:../x' },
});

describe('update-deps', () => {
  describe('readPins()', () => {
    it('reads the dev dependencies, empty when there are none', () => {
      expect(readPins(packageText, 'p')).toEqual({
        kind: 'pins',
        pins: { oxlint: '1.0.0', typescript: '7.0.0', local: 'link:../x' },
      });
      expect(readPins('{}', 'p')).toEqual({ kind: 'pins', pins: {} });
    });

    it('reports a text that is not usable', () => {
      expect(readPins('[', 'p').kind).toBe('problem');
      expect(readPins('[]', 'p').kind).toBe('problem');
      expect(readPins('{"devDependencies":[]}', 'p').kind).toBe('problem');
      expect(readPins('{"devDependencies":{"a":1}}', 'p').kind).toBe('problem');
    });
  });

  describe('isRegistrySpec()', () => {
    it('accepts versions and ranges, not links or tags', () => {
      expect(isRegistrySpec('1.2.3')).toBe(true);
      expect(isRegistrySpec('^1.2')).toBe(true);
      expect(isRegistrySpec('1.0.0-beta.1')).toBe(true);
      expect(isRegistrySpec('link:../x')).toBe(false);
      expect(isRegistrySpec('latest')).toBe(false);
    });
  });

  describe('resolutionManifest()', () => {
    it('holds only the registry pins as dev dependencies', () => {
      const text = resolutionManifest({ oxlint: '1.0.0', local: 'link:../x' });
      expect(JSON.parse(text ?? '')).toEqual({
        name: 'resolve',
        private: true,
        devDependencies: { oxlint: '1.0.0' },
      });
    });

    it('is undefined when there is nothing to resolve', () => {
      expect(resolutionManifest({ local: 'link:../x' })).toBeUndefined();
      expect(resolutionManifest({})).toBeUndefined();
    });
  });

  describe('pinChanges()', () => {
    const sent = { oxlint: '1.0.0', typescript: '7.0.0', local: 'link:../x' };

    it('lists the pins whose version moved', () => {
      const resolved = JSON.stringify({
        devDependencies: { oxlint: '1.1.0', typescript: '7.0.0' },
      });
      expect(pinChanges(sent, resolved)).toEqual({
        kind: 'changes',
        changes: [{ name: 'oxlint', from: '1.0.0', to: '1.1.0' }],
      });
    });

    it('reports a pin that Bun dropped and a text that is not usable', () => {
      expect(pinChanges(sent, '{"devDependencies":{"oxlint":"1.0.0"}}')).toEqual({
        kind: 'problem',
        message: 'Bun did not resolve typescript.',
      });
      expect(pinChanges(sent, '[').kind).toBe('problem');
    });
  });

  describe('withPins()', () => {
    it('sets the versions and keeps the rest and the key order', () => {
      const text = withPins(packageText, [{ name: 'oxlint', from: '1.0.0', to: '1.1.0' }]);
      expect(Object.keys(JSON.parse(text))).toEqual(['name', 'dependencies', 'devDependencies']);
      expect(JSON.parse(text).devDependencies.oxlint).toBe('1.1.0');
      expect(JSON.parse(text).devDependencies.typescript).toBe('7.0.0');
      expect(text.endsWith('}\n')).toBe(true);
    });

    it('returns the text itself for no changes', () => {
      expect(withPins(packageText, [])).toBe(packageText);
    });
  });

  describe('the project name in the lockfile', () => {
    it('fills the placeholder', () => {
      expect(fillName('{{name}}-tooling')).toBe('template-tooling');
    });

    it('reads the name of a package', () => {
      expect(packageName(packageText)).toBe('{{name}}-tooling');
      expect(packageName('{}')).toBeUndefined();
      expect(packageName('[')).toBeUndefined();
    });

    it('puts the placeholder back in the one place it was', () => {
      const lock = '{ "workspaces": { "": { "name": "template-tooling" } }, "other": 1 }';
      expect(unfillName(lock, '{{name}}-tooling')).toEqual({
        kind: 'text',
        text: '{ "workspaces": { "": { "name": "{{name}}-tooling" } }, "other": 1 }',
      });
    });

    it('refuses a lockfile with the name not once', () => {
      expect(unfillName('{}', '{{name}}-tooling').kind).toBe('problem');
      expect(
        unfillName('"name": "template-tooling" "name": "template-tooling"', '{{name}}-tooling')
          .kind,
      ).toBe('problem');
    });
  });

  describe('reports', () => {
    const changes = [{ name: 'oxlint', from: '1.0.0', to: '1.1.0' }];

    it('reports the changes, or that the template is up to date', () => {
      expect(depsReportLines(changes, true)).toEqual(['== template', '  oxlint: 1.0.0 → 1.1.0']);
      expect(depsReportLines([], false)).toEqual(['== template', '  up to date']);
      expect(depsReportLines([], true)).toEqual([]);
    });

    it('words the commit message and the summary', () => {
      expect(depsCommitMessage(changes)).toBe(
        "Update the template's pinned dev dependencies\n\noxlint: 1.0.0 → 1.1.0",
      );
      expect(depsSummaryLine(0, true)).toBe(
        "All the template's pinned dev dependencies are up to date.",
      );
      expect(depsSummaryLine(1, true)).toBe('Newer versions are available for 1 template pin.');
      expect(depsSummaryLine(2, false)).toBe('Updated 2 template pins.');
    });
  });
});
