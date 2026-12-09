import { redis, reddit } from '@devvit/web/server';

/** Hash: postId -> id of the app's pinned "share your score" comment. */
const THREADS_KEY = 'scoreThreads';

const THREAD_TEXT =
  '🏆 **Share your score!** Finish the course, then use **Comment** in the result popup: your score goes here as a reply.';

type CommentId = `t1_${string}`;
type PostId = `t3_${string}`;

const isCommentId = (value: string | undefined): value is CommentId =>
  value?.startsWith('t1_') === true;

/** Has a moderator removed (or someone deleted) the pinned thread? */
const isGone = async (id: CommentId): Promise<boolean> => {
  try {
    const comment = await reddit.getCommentById(id);
    return comment.removed || comment.body === '[deleted]';
  } catch {
    return true;
  }
};

/**
 * The pinned app comment that score comments reply to, created on first use
 * (and again if a moderator removed it). If two players race to create it,
 * one wins and the other's copy is deleted, so a post never has two.
 */
const scoreThread = async (postId: PostId): Promise<CommentId> => {
  const existing = await redis.hGet(THREADS_KEY, postId);
  if (isCommentId(existing)) {
    if (!(await isGone(existing))) return existing;
    console.warn(`Score thread ${existing} on ${postId} is gone; new one`);
    await redis.hDel(THREADS_KEY, [postId]);
  }

  const comment = await reddit.submitComment({
    id: postId,
    text: THREAD_TEXT,
    runAs: 'APP',
  });
  const won = (await redis.hSetNX(THREADS_KEY, postId, comment.id)) === 1;
  if (!won) {
    await comment.delete().catch((error: unknown) => {
      console.error(
        `Could not delete a spare score thread on ${postId}:`,
        error
      );
    });
    const winner = await redis.hGet(THREADS_KEY, postId);
    if (isCommentId(winner)) return winner;
    throw new Error(`Score thread for ${postId} vanished`);
  }
  try {
    await comment.distinguish(true);
  } catch (error) {
    // Still usable unpinned (e.g. the app isn't a moderator here).
    console.error(`Could not pin the score thread on ${postId}:`, error);
  }
  return comment.id;
};

/**
 * Post the player's own text, from their account, as a reply under the
 * post's pinned score thread. Never top-level.
 */
export const postScoreReply = async (
  postId: PostId,
  text: string
): Promise<void> => {
  await reddit.submitComment({
    id: await scoreThread(postId),
    text,
    runAs: 'USER',
  });
};
