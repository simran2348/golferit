import { redis } from '@devvit/web/server';
import { ROUND_TTL_SECONDS } from '../../shared/constants/game';

type StoredRound = {
  id: string;
  /** Server clock (ms) when the round started: the start of official timing. */
  startedAt: number;
};

const roundKey = (postId: string, userId: string) =>
  `round:${postId}:${userId}`;

const isStoredRound = (value: unknown): value is StoredRound =>
  typeof value === 'object' &&
  value !== null &&
  'id' in value &&
  typeof value.id === 'string' &&
  'startedAt' in value &&
  typeof value.startedAt === 'number';

/** One active round per user per post; starting again replaces the old one. */
export const startRound = async (
  postId: string,
  userId: string
): Promise<StoredRound> => {
  const round: StoredRound = { id: crypto.randomUUID(), startedAt: Date.now() };
  await redis.set(roundKey(postId, userId), JSON.stringify(round), {
    expiration: new Date(Date.now() + ROUND_TTL_SECONDS * 1000),
  });
  return round;
};

/**
 * Fetch and delete the active round so each round can be submitted once.
 * Returns null if there is no round or the id doesn't match.
 */
export const consumeRound = async (
  postId: string,
  userId: string,
  roundId: string
): Promise<StoredRound | null> => {
  const key = roundKey(postId, userId);
  const raw = await redis.get(key);
  if (!raw) return null;
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return null;
  }
  if (!isStoredRound(parsed) || parsed.id !== roundId) return null;
  await redis.del(key);
  return parsed;
};

/** Strokes and time of a validated round, as the player may share them. */
export type FinishedRound = { strokes: number; timeMs: number };

/** Hash per post: userId -> their last finished round, until it's shared. */
const finishedKey = (postId: string) => `finished:${postId}`;

const isFinishedRound = (value: unknown): value is FinishedRound =>
  typeof value === 'object' &&
  value !== null &&
  'strokes' in value &&
  typeof value.strokes === 'number' &&
  'timeMs' in value &&
  typeof value.timeMs === 'number';

export const saveFinishedRound = async (
  postId: string,
  userId: string,
  { strokes, timeMs }: FinishedRound
): Promise<void> => {
  await redis.hSet(finishedKey(postId), {
    [userId]: JSON.stringify({ strokes, timeMs }),
  });
};

/** Take the last finished round, so each can be shared only once. */
export const claimFinishedRound = async (
  postId: string,
  userId: string
): Promise<FinishedRound | null> => {
  const raw = await redis.hGet(finishedKey(postId), userId);
  if (!raw) return null;
  // Of two requests at once, only one deletes it.
  if ((await redis.hDel(finishedKey(postId), [userId])) === 0) return null;
  try {
    const parsed: unknown = JSON.parse(raw);
    return isFinishedRound(parsed) ? parsed : null;
  } catch {
    return null;
  }
};
