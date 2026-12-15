import { reddit, redis } from '@devvit/web/server';
import { isModeratorCached } from './moderators';

/**
 * Users who joined through the app's Join button, by user id. Reddit doesn't
 * let an app ask whether someone is subscribed, so this is what the app knows.
 */
const JOINED_KEY = 'members:joined';

const hasJoined = async (userId: string): Promise<boolean> =>
  (await redis.hGet(JOINED_KEY, userId)) !== undefined;

/**
 * Offer the Join button to logged-in players who aren't moderators and
 * haven't joined through it yet. Never fails: no button is the safe answer.
 */
export const canOfferJoin = async (
  userId: string | undefined
): Promise<boolean> => {
  if (!userId) return false;
  try {
    const [moderator, joined] = await Promise.all([
      isModeratorCached(userId),
      hasJoined(userId),
    ]);
    return !moderator && !joined;
  } catch (error) {
    console.error('Join check failed:', error);
    return false;
  }
};

/**
 * Subscribe the current user to this subreddit (runs as the user, so only on
 * their tap) and remember it. Already a member: Reddit treats it as a no-op.
 */
export const joinSubreddit = async (userId: string): Promise<void> => {
  await reddit.subscribeToCurrentSubreddit();
  await redis.hSet(JOINED_KEY, { [userId]: String(Date.now()) });
};
