import { redis, reddit } from '@devvit/web/server';
import {
  dailyPostData,
  formatChallengeDate,
  legacyChallengeNumber,
  previousDateKey,
} from '../../shared/daily';
import { clearSubmissions, listApproved, removeApproved } from './submissions';

const dailyKey = (dateKey: string) => `daily:${dateKey}`;
/** Number of the most recent daily posted in this subreddit. */
const DAILY_COUNT_KEY = 'dailyCount';
/**
 * No longer written: from when built-in holes and player courses took turns.
 * Cleared by a reset.
 */
const BUILT_IN_COUNT_KEY = 'dailyBuiltInCount';
const LAST_SOURCE_KEY = 'dailyLastSource';
/** Date of the most recent daily posted in this subreddit. */
const LAST_DAILY_KEY = 'lastDailyDate';
/** Date of the daily posted before the one on this date ('' if none). */
const previousDailyKey = (dateKey: string) => `dailyPrev:${dateKey}`;
/** Set while a moderator has paused automatic daily posts. */
const DAILY_PAUSED_KEY = 'dailyPaused';

export const isDailyPaused = async (): Promise<boolean> =>
  (await redis.get(DAILY_PAUSED_KEY)) !== undefined;

/** Set once a moderator has started daily challenges in this subreddit. */
const DAILY_STARTED_KEY = 'dailyStarted';

/**
 * Automatic daily posts begin only after a moderator posts the first daily
 * (or presses Resume): installing the app posts nothing. Subreddits from
 * before this setting, which already have a recent daily, count as started.
 */
export const isDailyStarted = async (dateKey: string): Promise<boolean> => {
  if ((await redis.get(DAILY_STARTED_KEY)) !== undefined) return true;
  const recent = await Promise.all([
    redis.get(LAST_DAILY_KEY),
    redis.get(dailyKey(dateKey)),
    redis.get(dailyKey(previousDateKey(dateKey))),
  ]);
  if (recent.every((value) => value === undefined)) return false;
  await redis.set(DAILY_STARTED_KEY, new Date().toISOString());
  return true;
};

/** Returns true if this call started them (false if already started). */
export const startDailyPosts = async (dateKey: string): Promise<boolean> => {
  if (await isDailyStarted(dateKey)) return false;
  await redis.set(DAILY_STARTED_KEY, new Date().toISOString());
  return true;
};

/** Returns false if it was already in that state. */
export const setDailyPaused = async (paused: boolean): Promise<boolean> => {
  if ((await isDailyPaused()) === paused) return false;
  if (paused) await redis.set(DAILY_PAUSED_KEY, new Date().toISOString());
  else await redis.del(DAILY_PAUSED_KEY);
  return true;
};

/**
 * Where the daily sequence stands before posting `dateKey`'s challenge.
 * Subreddits from before the counter existed had one daily every day,
 * numbered by date, so they carry on from yesterday's number.
 */
const dailySequence = async (
  dateKey: string
): Promise<{ lastNumber: number; lastDate: string }> => {
  const [count, lastDate] = await Promise.all([
    redis.get(DAILY_COUNT_KEY),
    redis.get(LAST_DAILY_KEY),
  ]);
  if (count !== undefined) {
    return { lastNumber: Number(count) || 0, lastDate: lastDate ?? '' };
  }
  const yesterday = previousDateKey(dateKey);
  const hadYesterday = (await redis.get(dailyKey(yesterday))) !== undefined;
  return hadYesterday
    ? { lastNumber: legacyChallengeNumber(dateKey) - 1, lastDate: yesterday }
    : { lastNumber: 0, lastDate: '' };
};

export type DailyPostResult =
  | { status: 'created' | 'exists'; postId: string }
  /** No approved course is waiting: nothing was posted. */
  | { status: 'noCourse' };

/**
 * Create the daily challenge post for a UTC date, at most once, with the
 * first approved course in the queue (which then leaves it). Safe to call
 * from the cron task and the moderator menu. Numbers count posted dailies,
 * so after a pause, or a day without a course, the next one is simply +1.
 */
export const ensureDailyPost = async (
  dateKey: string
): Promise<DailyPostResult> => {
  const existing = await redis.get(dailyKey(dateKey));
  if (existing) return { status: 'exists', postId: existing };

  const [next] = await listApproved();
  if (!next) return { status: 'noCourse' };

  const { lastNumber, lastDate } = await dailySequence(dateKey);
  const number = lastNumber + 1;
  const { design, author, creatorStrokes } = next;
  const postData = dailyPostData(dateKey, number, {
    design,
    author,
    creatorStrokes,
  });
  const post = await reddit.submitCustomPost({
    title: `Golferit Daily #${number}: ${design.name.trim()} by u/${author} (${formatChallengeDate(dateKey)})`,
    postData,
  });
  // Recorded only after the post exists, so a failed post skips no number.
  await Promise.all([
    redis.set(dailyKey(dateKey), post.id),
    redis.set(previousDailyKey(dateKey), lastDate),
    redis.set(LAST_DAILY_KEY, dateKey),
    redis.set(DAILY_COUNT_KEY, String(number)),
    removeApproved(next.id),
  ]);
  return { status: 'created', postId: post.id };
};

/**
 * Start daily challenges over: the next daily is #1, today can be posted
 * again, and automatic posts stay off until a moderator posts one (or
 * resumes). Empties the review list and the approved queue. Daily posts
 * already made stay up and playable.
 */
export const resetDailies = async (todayKey: string): Promise<void> => {
  await Promise.all([
    // '0' rather than deleting it: a missing count means "carry on from
    // yesterday's date-based number" for subreddits from before the count.
    redis.set(DAILY_COUNT_KEY, '0'),
    redis.del(
      LAST_DAILY_KEY,
      BUILT_IN_COUNT_KEY,
      LAST_SOURCE_KEY,
      DAILY_STARTED_KEY,
      DAILY_PAUSED_KEY,
      // Recent dailies would otherwise count as "started" and block today.
      dailyKey(todayKey),
      dailyKey(previousDateKey(todayKey))
    ),
    clearSubmissions(),
  ]);
};

/**
 * The newest daily's date, and the date of the daily before `dateKey`'s.
 * Null where nothing was recorded (dailies from before tracking).
 */
export const getDailyHistory = async (
  dateKey: string
): Promise<{ latest: string | null; previous: string | null }> => {
  const [latest, previous] = await Promise.all([
    redis.get(LAST_DAILY_KEY),
    redis.get(previousDailyKey(dateKey)),
  ]);
  return { latest: latest ?? null, previous: previous ?? null };
};
