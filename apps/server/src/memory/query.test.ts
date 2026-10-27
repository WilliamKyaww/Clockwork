import { describe, expect, it } from 'vitest';
import { ftsQuery } from './query.ts';

describe('ftsQuery', () => {
  it('keeps distinct meaningful words, quoted and joined with OR', () => {
    expect(ftsQuery('Summarise the release notes for the release')).toBe(
      '"summarise" OR "release" OR "notes"',
    );
  });

  it('makes FTS syntax inert', () => {
    const query = ftsQuery('scope:* OR "secret" NEAR(x y) -project ^admin');
    expect(query).toBe('"scope" OR "secret" OR "near" OR "project" OR "admin"');
    expect(query).not.toMatch(/[*:^()-]/);
  });

  it('returns null when nothing is searchable', () => {
    expect(ftsQuery('a to of it')).toBeNull();
    expect(ftsQuery('')).toBeNull();
  });

  it('caps the number of terms', () => {
    const many = Array.from({ length: 30 }, (_, index) => `word${index}`).join(' ');
    expect(ftsQuery(many, 5)?.split(' OR ')).toHaveLength(5);
  });

  it('keeps letters from other scripts', () => {
    expect(ftsQuery('Café crème brûlée')).toBe('"café" OR "crème" OR "brûlée"');
  });
});
