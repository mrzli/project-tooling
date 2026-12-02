import { describe, expect, it } from 'bun:test';

import { mergePackage } from '../src/merge';

const owned = { fields: ['private', 'type'], objects: ['scripts', 'devDependencies'] };

const template = JSON.stringify({
  name: 'x-tooling',
  private: true,
  type: 'module',
  scripts: { test: 'bun test' },
  devDependencies: { oxlint: '2.0.0', typescript: '7.0.2' },
});

describe('merge', () => {
  describe('mergePackage()', () => {
    it('keeps the project own text when nothing owned differs', () => {
      const project = `{"name":"mine","private":true,"type":"module","scripts":{"test":"bun test"},"devDependencies":{"oxlint":"2.0.0","typescript":"7.0.2"}}`;
      expect(mergePackage(template, project, owned)).toEqual({
        kind: 'merged',
        text: project,
        changed: [],
      });
    });

    it('takes the owned fields and entries and keeps the project own', () => {
      const project = JSON.stringify({
        name: 'mine',
        dependencies: { cli: 'link:.links/cli' },
        scripts: { custom: 'x', test: 'old' },
        devDependencies: { oxlint: '1.0.0', zod: '1.0.0' },
      });
      const merged = mergePackage(template, project, owned);
      expect(merged.kind).toBe('merged');
      if (merged.kind !== 'merged') {
        return;
      }
      expect(merged.changed).toEqual([
        'private',
        'type',
        'scripts.test',
        'devDependencies.oxlint',
        'devDependencies.typescript',
      ]);
      expect(JSON.parse(merged.text)).toEqual({
        name: 'mine',
        private: true,
        type: 'module',
        dependencies: { cli: 'link:.links/cli' },
        scripts: { custom: 'x', test: 'bun test' },
        devDependencies: { oxlint: '2.0.0', zod: '1.0.0', typescript: '7.0.2' },
      });
      expect(merged.text.endsWith('}\n')).toBe(true);
    });

    it('adds an owned object that the project lacks', () => {
      const merged = mergePackage(template, '{"name":"mine"}', owned);
      expect(merged.kind === 'merged' ? merged.changed : []).toContain('scripts.test');
    });

    it('reports a text that is not JSON or not an object', () => {
      expect(mergePackage('[', '{}', owned)).toEqual({
        kind: 'problem',
        message: 'The template package.json is not valid JSON.',
      });
      expect(mergePackage(template, '[]', owned)).toEqual({
        kind: 'problem',
        message: 'package.json is not a JSON object.',
      });
    });

    it('reports a template without an owned field or object, and a project object that is not one', () => {
      expect(mergePackage('{}', '{}', owned)).toEqual({
        kind: 'problem',
        message: 'The template package.json has no private.',
      });
      expect(mergePackage('{"private":true,"type":"module"}', '{}', owned)).toEqual({
        kind: 'problem',
        message: 'The template package.json has no scripts object.',
      });
      expect(mergePackage(template, '{"scripts":[]}', owned)).toEqual({
        kind: 'problem',
        message: 'scripts in package.json is not an object.',
      });
    });
  });
});
