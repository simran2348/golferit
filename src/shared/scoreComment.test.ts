import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import { scoreComment } from './scoreComment.ts';

describe('scoreComment', () => {
  const course = { name: 'Twin Lakes', par: 3 };

  test('says the course, strokes, par, time and result', () => {
    assert.equal(
      scoreComment(course, 2, 12_340),
      '⛳ Twin Lakes: 2 strokes (par 3) in 0:12.3. Birdie!'
    );
  });

  test('uses the singular for a hole in one', () => {
    assert.match(scoreComment(course, 1, 4_000), /: 1 stroke \(par 3\)/);
  });
});
