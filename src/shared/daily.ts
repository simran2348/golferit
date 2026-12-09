import type { CourseDefinition } from './types/course';
import { MAX_STROKES } from './constants/game';
import { buildCourseFromDesign } from './editor/buildCourse';
import { parseDesign, type CourseDesign } from './editor/design';

/**
 * Stored on each post via `submitCustomPost({ postData })` (2 KB limit) and
 * readable synchronously from `context.postData` on client and server.
 */
export type DailyPostData = {
  kind: 'daily';
  /** Always COMMUNITY_COURSE_ID (built-in holes used to go here). */
  courseId: string;
  /** UTC date key, YYYY-MM-DD. */
  date: string;
  number: number;
  /** The player's course a moderator approved. */
  community: CommunityCourse;
};

/**
 * A course built by a player in the editor. The whole design travels in the
 * post data (worst case ~1.2 KB of the 2 KB limit), so the course is frozen
 * at publish time and loads without any extra request.
 */
export type CommunityCourse = {
  design: CourseDesign;
  /** Reddit username of the creator, without the u/ prefix. */
  author: string;
  /** Strokes the creator needed when they verified the course. */
  creatorStrokes: number;
};

export type CommunityPostData = CommunityCourse & { kind: 'community' };

/**
 * Every post plays a player's course. Posts made on the old built-in holes
 * (removed) have no playable course: they parse to null.
 */
export type GolferitPostData = DailyPostData | CommunityPostData;

/** Shared id for community courses; leaderboards are per post anyway. */
export const COMMUNITY_COURSE_ID = 'community';
const AUTHOR_PATTERN = /^[A-Za-z0-9_-]{1,32}$/;

/** Daily challenge #1. */
const DAILY_EPOCH = '2026-11-18';
const DAY_MS = 24 * 60 * 60 * 1000;

export const utcDateKey = (date: Date): string =>
  date.toISOString().slice(0, 10);

const dateKeyToMs = (key: string): number => Date.parse(`${key}T00:00:00Z`);

export const previousDateKey = (key: string): string =>
  utcDateKey(new Date(dateKeyToMs(key) - DAY_MS));

/**
 * The number the old date-based scheme gave a day (days since the epoch, +1).
 * Only used to carry existing subreddits over to the posted-daily counter.
 */
export const legacyChallengeNumber = (key: string): number =>
  Math.round((dateKeyToMs(key) - dateKeyToMs(DAILY_EPOCH)) / DAY_MS) + 1;

/** A daily always plays a player's course, approved by a moderator. */
export const dailyPostData = (
  key: string,
  number: number,
  course: CommunityCourse
): DailyPostData => ({
  kind: 'daily',
  courseId: COMMUNITY_COURSE_ID,
  date: key,
  number,
  community: course,
});

/**
 * Creators can play their own daily for the streak, but they've practised it,
 * so their scores stay off its leaderboard.
 */
export const isOwnDaily = (post: GolferitPostData, username: string): boolean =>
  post.kind === 'daily' && post.community.author === username;

/**
 * Is a streak still alive today? `lastDate` is the player's last daily
 * played on its own day. The streak survives if that was today, or the most
 * recent daily before today's: days without a daily (paused) don't count.
 * `latestDaily` is the newest daily's date; `previousDaily` the one before
 * today's. Either can be null for dailies posted before this was tracked,
 * which falls back to calendar days.
 */
export const isStreakAlive = (
  lastDate: string | null,
  todayKey: string,
  latestDaily: string | null,
  previousDaily: string | null
): boolean => {
  if (lastDate === null) return false;
  if (lastDate === todayKey) return true;
  const latest = latestDaily ?? todayKey;
  const reference =
    latest === todayKey ? (previousDaily ?? previousDateKey(todayKey)) : latest;
  return lastDate === reference;
};

/**
 * Does finishing today's daily add to the streak (rather than restart it)?
 * Yes if the player finished the daily before it. `previousDaily` is '' for
 * the very first daily, and null when unknown (falls back to yesterday).
 */
export const extendsStreak = (
  lastDate: string | null,
  todayKey: string,
  previousDaily: string | null
): boolean =>
  lastDate !== null &&
  lastDate === (previousDaily ?? previousDateKey(todayKey));

/** "Nov 18" */
export const formatChallengeDate = (key: string): string =>
  new Date(dateKeyToMs(key)).toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    timeZone: 'UTC',
  });

const DATE_KEY = /^\d{4}-\d{2}-\d{2}$/;

/**
 * Validate post data from context. Null when the post has no playable course:
 * posts on the removed built-in holes, or posts from before post data.
 */
export const parsePostData = (value: unknown): GolferitPostData | null => {
  if (typeof value !== 'object' || value === null) return null;
  const kind = 'kind' in value ? value.kind : undefined;
  if (kind === 'community') {
    const course = parseCommunityCourse(value);
    return course ? { kind: 'community', ...course } : null;
  }
  if (kind !== 'daily') return null;
  const community =
    'community' in value ? parseCommunityCourse(value.community) : null;
  if (
    community &&
    'date' in value &&
    typeof value.date === 'string' &&
    DATE_KEY.test(value.date) &&
    'number' in value &&
    typeof value.number === 'number'
  ) {
    return {
      kind: 'daily',
      courseId: COMMUNITY_COURSE_ID,
      date: value.date,
      number: value.number,
      community,
    };
  }
  return null;
};

/**
 * A player's course, fully re-validated: the design must still build into a
 * playable course. Null if anything is off.
 */
export const parseCommunityCourse = (
  value: unknown
): CommunityCourse | null => {
  if (typeof value !== 'object' || value === null) return null;
  if (!('author' in value) || typeof value.author !== 'string') return null;
  if (!AUTHOR_PATTERN.test(value.author)) return null;
  if (!('creatorStrokes' in value) || !Number.isInteger(value.creatorStrokes)) {
    return null;
  }
  const creatorStrokes = Number(value.creatorStrokes);
  if (creatorStrokes < 1 || creatorStrokes > MAX_STROKES) return null;
  const design = 'design' in value ? parseDesign(value.design) : null;
  if (!design || !buildCommunityCourse(design)) return null;
  return { design, author: value.author, creatorStrokes };
};

/** Designs are immutable once published, so cache the built course. */
const builtCourses = new WeakMap<CourseDesign, CourseDefinition | null>();

export const buildCommunityCourse = (
  design: CourseDesign
): CourseDefinition | null => {
  const cached = builtCourses.get(design);
  if (cached !== undefined) return cached;
  const result = buildCourseFromDesign(design, COMMUNITY_COURSE_ID);
  const course = result.ok ? result.course : null;
  builtCourses.set(design, course);
  return course;
};

/** The player's course a post carries. */
export const communityCourseOf = (
  postData: GolferitPostData
): CommunityCourse =>
  postData.kind === 'community' ? postData : postData.community;

/**
 * The playable course. Null only if the design no longer builds, which
 * parsePostData already rules out.
 */
export const courseForPost = (
  postData: GolferitPostData
): CourseDefinition | null =>
  buildCommunityCourse(communityCourseOf(postData).design);

/** Post data and its course, or null if this post has nothing to play. */
export const playablePost = (
  value: unknown
): { post: GolferitPostData; course: CourseDefinition } | null => {
  const post = parsePostData(value);
  const course = post && courseForPost(post);
  return post && course ? { post, course } : null;
};

/** Label for the HUD and splash: "Daily Challenge #12" or "Community Course". */
export const postLabel = (postData: GolferitPostData): string =>
  postData.kind === 'daily'
    ? `Daily Challenge #${postData.number}`
    : 'Community Course';
