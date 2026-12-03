import { context, reddit, redis } from '@devvit/web/server';

/** Remembered for the splash button only, so feed views stay cheap. */
const CACHE_MS = 10 * 60 * 1000;
const cacheKey = (userId: string) => `isMod:${userId}`;

/** Live check: can the current user manage posts in this subreddit? */
export const isModerator = async (): Promise<boolean> => {
  const user = await reddit.getCurrentUser();
  if (!user) return false;
  const permissions = await user.getModPermissionsForSubreddit(
    context.subredditName
  );
  return permissions.includes('all') || permissions.includes('posts');
};

/** May be up to 10 minutes old: never use it to allow an action. */
export const isModeratorCached = async (userId: string): Promise<boolean> => {
  const cached = await redis.get(cacheKey(userId));
  if (cached !== undefined) return cached === '1';
  const moderator = await isModerator();
  await redis.set(cacheKey(userId), moderator ? '1' : '0', {
    expiration: new Date(Date.now() + CACHE_MS),
  });
  return moderator;
};
