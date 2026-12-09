import { reddit, redis } from '@devvit/web/server';
import type { CommunityPostData } from '../../shared/daily';
import type { CourseDesign } from '../../shared/editor/design';
import { fitsInPost } from './publishValidation';

/** One published course per user per window, to keep the feed from flooding. */
const COOLDOWN_MS = 5 * 60 * 1000;
const cooldownKey = (userId: string) => `publishCooldown:${userId}`;

/** Milliseconds until this user may publish again (0 = now). */
export const publishCooldownLeft = async (userId: string): Promise<number> => {
  const until = Number(await redis.get(cooldownKey(userId)));
  return Number.isFinite(until) ? Math.max(until - Date.now(), 0) : 0;
};

/**
 * Create the community post from the creator's own account (they pressed
 * Publish, and the dialog says it posts from their account). The course is
 * their content, so it carries their name, karma and account standing, and
 * goes through the subreddit's usual rules for user posts. Daily challenges
 * are different: moderators approve each one, then the app posts it.
 */
export const publishCommunityCourse = async (
  userId: string,
  author: string,
  design: CourseDesign,
  creatorStrokes: number
): Promise<{ postId: string; url: string }> => {
  const postData: CommunityPostData = {
    kind: 'community',
    design,
    author,
    creatorStrokes,
  };
  if (!fitsInPost(postData)) throw new Error('Course too large for a post');
  const name = design.name.trim();
  const post = await reddit.submitCustomPost({
    runAs: 'USER',
    // Everything the player wrote, for Reddit's checks on user content: the
    // name is the only free text (the layout is tiles from a fixed palette).
    userGeneratedContent: { text: name },
    title: `${name} · Par ${design.par}`,
    postData,
  });
  const until = Date.now() + COOLDOWN_MS;
  await redis.set(cooldownKey(userId), String(until), {
    expiration: new Date(until),
  });
  return { postId: post.id, url: post.url };
};
