export type DiffLineKind = 'add' | 'remove' | 'context' | 'hunk';

export interface DiffLine {
  kind: DiffLineKind;
  text: string;
}

/** Parses a unified diff, dropping the file header lines. */
export function parsePatch(patch: string): DiffLine[] {
  const lines: DiffLine[] = [];
  for (const line of patch.split('\n')) {
    if (
      line.startsWith('Index:') ||
      line.startsWith('===') ||
      line.startsWith('--- ') ||
      line.startsWith('+++ ') ||
      // "\ No newline at end of file"
      line.startsWith('\\')
    ) {
      continue;
    }
    if (line.startsWith('@@')) {
      lines.push({ kind: 'hunk', text: line });
    } else if (line.startsWith('+')) {
      lines.push({ kind: 'add', text: line.slice(1) });
    } else if (line.startsWith('-')) {
      lines.push({ kind: 'remove', text: line.slice(1) });
    } else if (line.length > 0 || lines.length > 0) {
      lines.push({ kind: 'context', text: line.startsWith(' ') ? line.slice(1) : line });
    }
  }
  while (lines.at(-1)?.kind === 'context' && lines.at(-1)?.text === '') {
    lines.pop();
  }
  return lines;
}

/** "@@ -3,4 +3,6 @@" becomes "From line 3" (the line in the new version). */
export function hunkLabel(header: string): string {
  const match = /^@@ -\d+(?:,\d+)? \+(\d+)(?:,\d+)? @@/.exec(header);
  return match ? `From line ${match[1]}` : header;
}
