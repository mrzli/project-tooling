// Copied from mrzli/project-tooling by its sync. Edit it there.
import { describe, expect, it } from 'bun:test';

import { isReport, reporter } from '../../src/logged-runs/report';

describe('report', () => {
  describe('reporter()', () => {
    it('sends each message to the parent with its stream when there is a channel', () => {
      const sent: unknown[] = [];
      const output: string[] = [];
      const report = reporter(
        {
          out: (line) => output.push(`out ${line}`),
          err: (line) => output.push(`err ${line}`),
        },
        (message) => sent.push(message),
      );
      report.out('a');
      report.err('b');
      expect({ sent, output }).toEqual({
        sent: [
          { stream: 'out', text: 'a' },
          { stream: 'err', text: 'b' },
        ],
        output: [],
      });
    });

    it('writes to the output without a channel', () => {
      const output: string[] = [];
      const report = reporter(
        {
          out: (line) => output.push(`out ${line}`),
          err: (line) => output.push(`err ${line}`),
        },
        undefined,
      );
      report.out('a');
      report.err('b');
      expect(output).toEqual(['out a', 'err b']);
    });
  });

  describe('isReport()', () => {
    it('accepts a report', () => {
      expect(isReport({ stream: 'err', text: 'x' })).toBe(true);
    });

    it('refuses anything else', () => {
      expect(isReport('x')).toBe(false);
      expect(isReport(undefined)).toBe(false);
      expect(isReport([])).toBe(false);
      expect(isReport({ stream: 'other', text: 'x' })).toBe(false);
      expect(isReport({ stream: 'out' })).toBe(false);
    });
  });
});
