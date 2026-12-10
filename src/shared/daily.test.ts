import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import { createStarterDesign } from './editor/design.ts';
import {
  COMMUNITY_COURSE_ID,
  dailyPostData,
  extendsStreak,
  isOwnDaily,
  isStreakAlive,
  legacyChallengeNumber,
  parsePostData,
  playablePost,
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

describe('dailyPostData', () => {
  test('carries the approved course; the number is not the date', () => {
    const course = {
      design: createStarterDesign(),
      author: 'green_putter',
      creatorStrokes: 2,
    };
    const data = dailyPostData('2026-12-25', 7, course);
    assert.equal(data.number, 7);
    assert.equal(data.date, '2026-12-25');
    assert.equal(data.courseId, COMMUNITY_COURSE_ID);
    assert.deepEqual(data.community, course);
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
  const community = {
    design: createStarterDesign(),
    author: 'green_putter',
    creatorStrokes: 2,
  };
  const daily = {
    kind: 'daily',
    courseId: COMMUNITY_COURSE_ID,
    date: '2026-11-20',
    number: 3,
    community,
  };

  test('accepts a valid daily and drops unknown extra fields', () => {
    assert.deepEqual(parsePostData(daily), daily);
    assert.deepEqual(parsePostData({ ...daily, x: 1 }), daily);
  });

  test('daily data with a bad date or number has nothing to play', () => {
    const broken: unknown[] = [
      { ...daily, date: undefined },
      { ...daily, date: '20-11-2026' },
      { ...daily, number: '3' },
    ];
    for (const value of broken) assert.equal(parsePostData(value), null);
  });

  test('posts on the removed built-in holes have nothing to play', () => {
    const old: unknown[] = [
      { kind: 'daily', courseId: 'meadow-mill', date: '2026-11-20', number: 3 },
      { kind: 'practice', courseId: 'bumper-lane' },
    ];
    for (const value of old) {
      assert.equal(parsePostData(value), null);
      assert.equal(playablePost(value), null);
    }
  });

  test('junk has nothing to play', () => {
    const junk: unknown[] = [
      null,
      undefined,
      42,
      'daily',
      [],
      {},
      { kind: 'daily' },
      { courseId: 7 },
    ];
    for (const value of junk) assert.equal(parsePostData(value), null);
  });

  test('a playable post comes with its built course', () => {
    const playable = playablePost(daily);
    assert.equal(playable?.course.name, community.design.name);
    assert.equal(playable?.post.kind, 'daily');
  });
});

describe('postLabel', () => {
  test('labels daily posts with their number', () => {
    assert.equal(
      postLabel(
        dailyPostData(EPOCH, 1, {
          design: createStarterDesign(),
          author: 'green_putter',
          creatorStrokes: 2,
        })
      ),
      'Daily Challenge #1'
    );
  });
});

describe('community dailies', () => {
  const course = {
    design: createStarterDesign(),
    author: 'green_putter',
    creatorStrokes: 2,
  };
  const daily = dailyPostData('2026-12-05', 12, course);

  test('round-trip through JSON and play the player course', () => {
    const playable = playablePost(JSON.parse(JSON.stringify(daily)));
    assert.deepEqual(playable?.post, daily);
    assert.equal(playable?.course.name, course.design.name);
    assert.equal(postLabel(daily), 'Daily Challenge #12');
  });

  test('a broken player course has nothing to play', () => {
    assert.equal(
      parsePostData({ ...daily, community: { ...course, author: '' } }),
      null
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
    const course = playablePost(community)?.course;
    assert.equal(course?.id, COMMUNITY_COURSE_ID);
    assert.equal(course?.name, design.name);
    assert.equal(course?.par, design.par);
  });

  test('labels the post with its author', () => {
    assert.equal(
      postLabel({ kind: 'community', design, author: 'a', creatorStrokes: 2 }),
      'Community Course'
    );
  });

  test('bad community data has nothing to play', () => {
    const bad: unknown[] = [
      { ...community, design: { ...design, tiles: 'x' } },
      // Parses, but no longer builds into a playable course.
      {
        ...community,
        design: {
          ...design,
          items: design.items.filter((i) => i.kind !== 'cup'),
        },
      },
      { ...community, author: '' },
      { ...community, author: 'has spaces' },
      { ...community, author: 7 },
      { ...community, creatorStrokes: 0 },
      { ...community, creatorStrokes: 11 },
      { ...community, creatorStrokes: 2.5 },
      { kind: 'community' },
    ];
    for (const value of bad) assert.equal(parsePostData(value), null);
  });
});
