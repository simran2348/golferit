import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import { COURSE_CATALOG, DEFAULT_COURSE } from './courses/index.ts';
import { createStarterDesign, withTile } from './editor/design.ts';
import {
  COMMUNITY_COURSE_ID,
  courseForPost,
  courseForNumber,
  dailyPostData,
  extendsStreak,
  isCommunityTurn,
  isOwnDaily,
  isStreakAlive,
  legacyChallengeNumber,
  parsePostData,
  postLabel,
  previousDateKey,
  utcDateKey,
} from './daily.ts';

const EPOCH = '2026-11-18';

describe('utcDateKey', () => {
  test('uses the UTC date, not the local one', () => {
    // 23:30 in New York on Nov 18 is already Nov 19 in UTC.
    assert.equal(
      utcDateKey(new Date('2026-11-18T23:30:00-05:00')),
      '2026-11-19'
    );
    // 01:00 in Tokyo on Nov 19 is still Nov 18 in UTC.
    assert.equal(
      utcDateKey(new Date('2026-11-19T01:00:00+09:00')),
      '2026-11-18'
    );
  });

  test('handles the first and last millisecond of a day', () => {
    assert.equal(utcDateKey(new Date(Date.UTC(2026, 10, 18))), '2026-11-18');
    assert.equal(
      utcDateKey(new Date(Date.UTC(2026, 10, 18, 23, 59, 59, 999))),
      '2026-11-18'
    );
  });
});

describe('previousDateKey', () => {
  test('steps back across month and year ends', () => {
    assert.equal(previousDateKey('2026-11-19'), '2026-11-18');
    assert.equal(previousDateKey('2026-12-01'), '2026-11-30');
    assert.equal(previousDateKey('2027-03-01'), '2027-02-28');
    assert.equal(previousDateKey('2028-03-01'), '2028-02-29');
    assert.equal(previousDateKey('2027-01-01'), '2026-12-31');
  });
});

describe('legacyChallengeNumber', () => {
  test('the epoch is #1 and numbers go up by one a day', () => {
    assert.equal(legacyChallengeNumber(EPOCH), 1);
    assert.equal(legacyChallengeNumber('2026-11-19'), 2);
    assert.equal(legacyChallengeNumber('2026-12-01'), 14);
    assert.equal(legacyChallengeNumber('2027-03-15'), 118);
  });
});

describe('courseForNumber', () => {
  test('rotates through the whole catalog in order, then repeats', () => {
    const count = COURSE_CATALOG.length;
    for (let n = 1; n <= count * 2 + 1; n++) {
      assert.equal(courseForNumber(n).id, COURSE_CATALOG[(n - 1) % count]?.id);
    }
  });

  test('stays inside the catalog for numbers below 1', () => {
    const last = COURSE_CATALOG[COURSE_CATALOG.length - 1];
    assert.equal(courseForNumber(0).id, last?.id);
  });
});

describe('dailyPostData', () => {
  test('number and rotation place are separate, and not the date', () => {
    const data = dailyPostData('2026-12-25', 7, {
      kind: 'builtIn',
      builtInNumber: 4,
    });
    assert.equal(data.number, 7);
    assert.equal(data.date, '2026-12-25');
    assert.equal(data.courseId, courseForNumber(4).id);
  });
});

describe('streaks across paused days', () => {
  // Dailies on the 20th and 21st, paused 22nd-24th, resumed on the 25th.
  const before = '2026-11-21';
  const resumed = '2026-11-25';

  test('finishing the first daily after a pause extends the streak', () => {
    assert.equal(extendsStreak(before, resumed, before), true);
  });

  test('missing the daily before it restarts the streak', () => {
    assert.equal(extendsStreak('2026-11-20', resumed, before), false);
    assert.equal(extendsStreak(null, resumed, before), false);
  });

  test('the very first daily has nothing before it', () => {
    assert.equal(extendsStreak('2026-11-24', '2026-11-25', ''), false);
  });

  test('unknown history falls back to calendar days', () => {
    assert.equal(extendsStreak('2026-11-24', '2026-11-25', null), true);
    assert.equal(extendsStreak('2026-11-23', '2026-11-25', null), false);
  });

  test('stays alive on paused days for players of the latest daily', () => {
    assert.equal(isStreakAlive(before, '2026-11-23', before, null), true);
    assert.equal(
      isStreakAlive('2026-11-20', '2026-11-23', before, null),
      false
    );
  });

  test('on a day with a daily, alive if played today or the daily before', () => {
    assert.equal(isStreakAlive(resumed, resumed, resumed, before), true);
    assert.equal(isStreakAlive(before, resumed, resumed, before), true);
    assert.equal(isStreakAlive('2026-11-20', resumed, resumed, before), false);
    assert.equal(isStreakAlive(null, resumed, resumed, before), false);
  });

  test('without history, yesterday keeps it alive', () => {
    assert.equal(isStreakAlive('2026-11-24', resumed, null, null), true);
    assert.equal(isStreakAlive('2026-11-23', resumed, null, null), false);
  });
});

describe('parsePostData', () => {
  const courseId = COURSE_CATALOG[1]?.id ?? DEFAULT_COURSE.id;
  const fallback = { kind: 'practice', courseId: DEFAULT_COURSE.id };

  test('accepts valid daily data', () => {
    const daily = { kind: 'daily', courseId, date: '2026-11-20', number: 3 };
    assert.deepEqual(parsePostData(daily), daily);
  });

  test('accepts valid practice data', () => {
    assert.deepEqual(parsePostData({ kind: 'practice', courseId }), {
      kind: 'practice',
      courseId,
    });
  });

  test('drops unknown extra fields', () => {
    assert.deepEqual(parsePostData({ kind: 'practice', courseId, x: 1 }), {
      kind: 'practice',
      courseId,
    });
  });

  test('daily data with a bad date or number becomes practice on that course', () => {
    const broken: unknown[] = [
      { kind: 'daily', courseId, number: 3 },
      { kind: 'daily', courseId, date: '20-11-2026', number: 3 },
      { kind: 'daily', courseId, date: '2026-11-20', number: '3' },
    ];
    for (const value of broken) {
      assert.deepEqual(parsePostData(value), { kind: 'practice', courseId });
    }
  });

  test('junk falls back to practice on the default course', () => {
    const junk: unknown[] = [
      null,
      undefined,
      42,
      'daily',
      [],
      {},
      { kind: 'daily' },
      { courseId: 7 },
      { kind: 'practice', courseId: 'no-such-course' },
    ];
    for (const value of junk) {
      assert.deepEqual(parsePostData(value), fallback);
    }
  });
});

describe('postLabel', () => {
  test('labels daily posts with their number', () => {
    assert.equal(
      postLabel({
        kind: 'daily',
        courseId: DEFAULT_COURSE.id,
        date: EPOCH,
        number: 1,
      }),
      'Daily Challenge #1'
    );
  });

  test('leaves old practice posts unlabelled', () => {
    assert.equal(
      postLabel({ kind: 'practice', courseId: DEFAULT_COURSE.id }),
      null
    );
  });
});

describe('community dailies', () => {
  const course = {
    design: createStarterDesign(),
    author: 'green_putter',
    creatorStrokes: 2,
  };
  const daily = dailyPostData('2026-12-05', 12, { kind: 'community', course });

  test('round-trip through JSON and play the player course', () => {
    const parsed = parsePostData(JSON.parse(JSON.stringify(daily)));
    assert.deepEqual(parsed, daily);
    assert.equal(courseForPost(parsed).name, course.design.name);
    assert.equal(postLabel(parsed), 'Daily Challenge #12');
  });

  test('a broken player course falls back to the default course', () => {
    assert.deepEqual(
      parsePostData({ ...daily, community: { ...course, author: '' } }),
      { kind: 'practice', courseId: DEFAULT_COURSE.id }
    );
  });

  test('only the creator of a daily is off its leaderboard', () => {
    assert.equal(isOwnDaily(daily, 'green_putter'), true);
    assert.equal(isOwnDaily(daily, 'someone_else'), false);
    // Community posts rank their creator as before.
    assert.equal(
      isOwnDaily({ kind: 'community', ...course }, 'green_putter'),
      false
    );
    const builtIn = dailyPostData('2026-12-05', 12, {
      kind: 'builtIn',
      builtInNumber: 12,
    });
    assert.equal(isOwnDaily(builtIn, 'green_putter'), false);
  });

  test('take turns with built-in holes while any are queued', () => {
    assert.equal(isCommunityTurn(false, 1), true);
    assert.equal(isCommunityTurn(true, 3), false);
    assert.equal(isCommunityTurn(false, 0), false);
  });
});

describe('community posts', () => {
  const design = createStarterDesign();
  const community = {
    kind: 'community',
    design,
    author: 'green_putter',
    creatorStrokes: 2,
  };

  test('valid community data round-trips through JSON', () => {
    assert.deepEqual(
      parsePostData(JSON.parse(JSON.stringify(community))),
      community
    );
  });

  test('builds its course from the design', () => {
    const course = courseForPost(parsePostData(community));
    assert.equal(course.id, COMMUNITY_COURSE_ID);
    assert.equal(course.name, design.name);
    assert.equal(course.par, design.par);
  });

  test('labels the post with its author', () => {
    assert.equal(postLabel(parsePostData(community)), 'Community Course');
  });

  test('bad community data falls back to the default course', () => {
    const fallback = { kind: 'practice', courseId: DEFAULT_COURSE.id };
    const bad: unknown[] = [
      { ...community, design: { ...design, tiles: 'x' } },
      // Parses, but no longer builds into a playable course.
      { ...community, design: withTile(design, 0, 0, 'track') },
      { ...community, author: '' },
      { ...community, author: 'has spaces' },
      { ...community, author: 7 },
      { ...community, creatorStrokes: 0 },
      { ...community, creatorStrokes: 11 },
      { ...community, creatorStrokes: 2.5 },
      { kind: 'community' },
    ];
    for (const value of bad) assert.deepEqual(parsePostData(value), fallback);
  });
});
