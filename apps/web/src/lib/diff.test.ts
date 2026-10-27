import { describe, expect, it } from 'vitest';
import { hunkLabel, parsePatch } from './diff.ts';

// As produced by the `diff` package's createTwoFilesPatch on the server.
const PATCH = [
  'Index: notes/plan.md',
  '===================================================================',
  '--- notes/plan.md\tcurrent',
  '+++ notes/plan.md\tproposed',
  '@@ -1,3 +1,3 @@',
  ' # Plan',
  '-Ship the beta.',
  '+Ship the beta on Friday.',
  ' Then rest.',
  '\\ No newline at end of file',
  '',
].join('\n');

describe('parsePatch', () => {
  it('keeps hunks and changed lines and drops the file headers', () => {
    expect(parsePatch(PATCH)).toEqual([
      { kind: 'hunk', text: '@@ -1,3 +1,3 @@' },
      { kind: 'context', text: '# Plan' },
      { kind: 'remove', text: 'Ship the beta.' },
      { kind: 'add', text: 'Ship the beta on Friday.' },
      { kind: 'context', text: 'Then rest.' },
    ]);
  });

  it('labels hunks by their line in the new version', () => {
    expect(hunkLabel('@@ -10,4 +12,6 @@ heading')).toBe('From line 12');
    expect(hunkLabel('@@ -1 +1 @@')).toBe('From line 1');
  });
});
