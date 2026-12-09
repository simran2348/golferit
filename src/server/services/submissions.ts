import { redis } from '@devvit/web/server';
import type { CourseSubmission } from '../../shared/api';
import { parseCommunityCourse, type CommunityCourse } from '../../shared/daily';

/** Hash: userId -> submission waiting for review. One per player. */
const PENDING_KEY = 'dailySubmissions';
/** Hash: submission id -> approved submission waiting for its day. */
const APPROVED_KEY = 'dailyApproved';

/** `sortAt` is when it joined its list: submitted, or approved. */
type Stored = CourseSubmission & { sortAt: number };

const parseStored = (raw: string | undefined): Stored | null => {
  if (!raw) return null;
  let value: unknown;
  try {
    value = JSON.parse(raw);
  } catch {
    return null;
  }
  const course = parseCommunityCourse(value);
  if (!course || typeof value !== 'object' || value === null) return null;
  if (!('id' in value) || typeof value.id !== 'string') return null;
  if (!('submittedAt' in value) || typeof value.submittedAt !== 'number') {
    return null;
  }
  if (!('sortAt' in value) || typeof value.sortAt !== 'number') return null;
  return {
    ...course,
    id: value.id,
    submittedAt: value.submittedAt,
    sortAt: value.sortAt,
  };
};

const toSubmission = ({ sortAt: _, ...rest }: Stored): CourseSubmission => rest;

const list = async (key: string): Promise<CourseSubmission[]> =>
  Object.values(await redis.hGetAll(key))
    .flatMap((raw) => parseStored(raw) ?? [])
    .sort((a, b) => a.sortAt - b.sortAt)
    .map(toSubmission);

/** Oldest first. */
export const listPending = () => list(PENDING_KEY);
/** In posting order: first approved, first posted. */
export const listApproved = () => list(APPROVED_KEY);

export const countPending = (): Promise<number> => redis.hLen(PENDING_KEY);

export const hasPending = async (userId: string): Promise<boolean> =>
  (await redis.hGet(PENDING_KEY, userId)) !== undefined;

/** Returns false if the player already has a course waiting. */
export const submitForDaily = async (
  userId: string,
  course: CommunityCourse
): Promise<boolean> => {
  const now = Date.now();
  const stored: Stored = {
    design: course.design,
    author: course.author,
    creatorStrokes: course.creatorStrokes,
    // Unique per submission, so a moderator can't decide on a newer one.
    id: `${userId}-${now}`,
    submittedAt: now,
    sortAt: now,
  };
  return (
    (await redis.hSetNX(PENDING_KEY, userId, JSON.stringify(stored))) === 1
  );
};

/**
 * Take a submission off the pending list. Null if it's gone, e.g. another
 * moderator got there first: only one caller ever gets it.
 */
const claimPending = async (
  id: string
): Promise<{ userId: string; stored: Stored } | null> => {
  const userId = id.slice(0, id.lastIndexOf('-'));
  if (!userId) return null;
  const stored = parseStored(await redis.hGet(PENDING_KEY, userId));
  if (stored?.id !== id) return null;
  return (await redis.hDel(PENDING_KEY, [userId])) === 1
    ? { userId, stored }
    : null;
};

export const approveSubmission = async (
  id: string
): Promise<CourseSubmission | null> => {
  const claimed = await claimPending(id);
  if (!claimed) return null;
  const { userId, stored } = claimed;
  try {
    await redis.hSet(APPROVED_KEY, {
      [id]: JSON.stringify({ ...stored, sortAt: Date.now() }),
    });
  } catch (error) {
    // Don't lose the course: put it back for another try.
    await redis.hSetNX(PENDING_KEY, userId, JSON.stringify(stored));
    throw error;
  }
  return toSubmission(stored);
};

export const rejectSubmission = async (
  id: string
): Promise<CourseSubmission | null> => {
  const claimed = await claimPending(id);
  return claimed && toSubmission(claimed.stored);
};

/** Returns false if it wasn't in the queue (already posted or removed). */
export const removeApproved = async (id: string): Promise<boolean> =>
  (await redis.hDel(APPROVED_KEY, [id])) === 1;

/** Empty both lists (a full reset of daily challenges). */
export const clearSubmissions = async (): Promise<void> => {
  await redis.del(PENDING_KEY, APPROVED_KEY);
};
