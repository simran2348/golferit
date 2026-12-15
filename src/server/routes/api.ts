import { Hono, type Context } from 'hono';
import { context, reddit } from '@devvit/web/server';
import {
  SCORE_COMMENT_MAX_LENGTH,
  type CommentScoreResponse,
  type ErrorCode,
  type ErrorResponse,
  type InitResponse,
  type JoinResponse,
  type StartRoundResponse,
  type SubmitRoundResponse,
} from '../../shared/api';
import { isOwnDaily, utcDateKey } from '../../shared/daily';
import { getCurrentPost } from '../services/courses';
import { canOfferJoin, joinSubreddit } from '../services/membership';
import { postScoreReply } from '../services/scoreThread';
import {
  getLeaderboard,
  getPersonalBest,
  recordScore,
} from '../services/leaderboard';
import { getStreak, recordDailyCompletion } from '../services/streaks';
import { editor } from './editor';
import { review } from './review';
import {
  claimFinishedRound,
  consumeRound,
  saveFinishedRound,
  startRound,
} from '../services/rounds';
import { parseSubmitRequest, validateRound } from '../services/roundValidation';

export const api = new Hono();

api.route('/editor', editor);
api.route('/review', review);

const STATUS: Record<ErrorCode, 400 | 401 | 403 | 404 | 500> = {
  invalid: 400,
  unauthenticated: 401,
  forbidden: 403,
  not_found: 404,
  server: 500,
};

/** For posts made on the removed built-in holes. */
const UNAVAILABLE = 'This course is no longer available';

const fail = (c: Context, code: ErrorCode, message: string) =>
  c.json<ErrorResponse>({ status: 'error', code, message }, STATUS[code]);

const describe = (error: unknown) =>
  error instanceof Error ? error.message : 'Unknown error';

/**
 * Identity always comes from the trusted Devvit request context, never from
 * the request body.
 */
api.get('/init', async (c) => {
  const { postId, userId } = context;
  if (!postId) return fail(c, 'invalid', 'postId missing from context');
  try {
    const today = utcDateKey(new Date());
    const [username, best, streak, canJoin] = await Promise.all([
      reddit.getCurrentUsername(),
      userId ? getPersonalBest(postId, userId) : null,
      userId ? getStreak(userId, today) : null,
      canOfferJoin(userId),
    ]);
    return c.json<InitResponse>({
      type: 'init',
      postId,
      username: username ?? null,
      post: getCurrentPost()?.post ?? null,
      best,
      streak,
      canJoin,
    });
  } catch (error) {
    console.error(`Init failed for post ${postId}:`, error);
    return fail(c, 'server', `Initialization failed: ${describe(error)}`);
  }
});

/** Join this subreddit, as the user who tapped Join. */
api.post('/join', async (c) => {
  const { userId } = context;
  if (!userId) return fail(c, 'unauthenticated', 'Log in to join');
  try {
    await joinSubreddit(userId);
    return c.json<JoinResponse>({ type: 'joined' });
  } catch (error) {
    console.error(`Join failed for ${userId}:`, error);
    return fail(c, 'server', 'Could not join right now. Try again.');
  }
});

api.get('/leaderboard', async (c) => {
  const { postId, userId } = context;
  if (!postId) return fail(c, 'invalid', 'postId missing from context');
  try {
    return c.json(await getLeaderboard(postId, userId));
  } catch (error) {
    console.error(`Leaderboard failed for post ${postId}:`, error);
    return fail(c, 'server', 'Could not load leaderboard');
  }
});

/** Called on the first putt. Official timing starts when this arrives. */
api.post('/round/start', async (c) => {
  const { postId, userId } = context;
  if (!postId) return fail(c, 'invalid', 'postId missing from context');
  if (!userId) return fail(c, 'unauthenticated', 'Log in to save scores');
  if (!getCurrentPost()) return fail(c, 'not_found', UNAVAILABLE);
  try {
    const round = await startRound(postId, userId);
    return c.json<StartRoundResponse>({
      type: 'roundStarted',
      roundId: round.id,
    });
  } catch (error) {
    console.error(`Round start failed for post ${postId}:`, error);
    return fail(c, 'server', 'Could not start round');
  }
});

/** Called when the ball drops. Validates, then records the player's best. */
api.post('/round/submit', async (c) => {
  const receivedAt = Date.now();
  const { postId, userId } = context;
  if (!postId) return fail(c, 'invalid', 'postId missing from context');
  if (!userId) return fail(c, 'unauthenticated', 'Log in to save scores');

  let body: unknown;
  try {
    body = await c.req.json();
  } catch {
    return fail(c, 'invalid', 'Body must be JSON');
  }
  const request = parseSubmitRequest(body);
  if (!request) return fail(c, 'invalid', 'Malformed round submission');
  const current = getCurrentPost();
  if (!current) return fail(c, 'not_found', UNAVAILABLE);

  try {
    const round = await consumeRound(postId, userId, request.roundId);
    if (!round) return fail(c, 'not_found', 'Round not found or expired');

    const result = validateRound(
      request,
      current.course,
      receivedAt - round.startedAt
    );
    if (typeof result === 'string') {
      console.warn(`Rejected round from ${userId} on ${postId}: ${result}`);
      return fail(c, 'invalid', result);
    }

    const username = (await reddit.getCurrentUsername()) ?? 'unknown';
    const { post } = current;
    const ranked = !isOwnDaily(post, username);
    const isPersonalBest =
      ranked &&
      (await recordScore(
        postId,
        userId,
        username,
        result.strokes,
        result.timeMs,
        request.shots
      ));

    // Streaks count only today's daily challenge, played today (UTC).
    const today = utcDateKey(new Date(receivedAt));
    const countedForStreak = post.kind === 'daily' && post.date === today;
    const [leaderboard, streak] = await Promise.all([
      getLeaderboard(postId, userId),
      countedForStreak
        ? recordDailyCompletion(userId, today)
        : getStreak(userId, today),
      saveFinishedRound(postId, userId, result),
    ]);
    return c.json<SubmitRoundResponse>({
      type: 'roundSubmitted',
      strokes: result.strokes,
      timeMs: result.timeMs,
      isPersonalBest,
      ranked,
      leaderboard,
      streak,
      countedForStreak,
    });
  } catch (error) {
    console.error(`Round submit failed for post ${postId}:`, error);
    return fail(c, 'server', 'Could not save round');
  }
});

/**
 * Post the player's own words about the round they just finished, from their
 * account, as a reply under the post's pinned score thread (never top-level).
 * Once per finished round, so it can't be used to spam.
 */
api.post('/round/comment', async (c) => {
  const { postId, userId } = context;
  if (!postId) return fail(c, 'invalid', 'postId missing from context');
  if (!userId) return fail(c, 'unauthenticated', 'Log in to comment');
  if (!getCurrentPost()) return fail(c, 'not_found', UNAVAILABLE);
  let body: unknown;
  try {
    body = await c.req.json();
  } catch {
    return fail(c, 'invalid', 'Body must be JSON');
  }
  const text =
    typeof body === 'object' &&
    body !== null &&
    'text' in body &&
    typeof body.text === 'string'
      ? body.text.trim()
      : '';
  if (!text) return fail(c, 'invalid', 'Write something to post');
  if (text.length > SCORE_COMMENT_MAX_LENGTH) {
    return fail(c, 'invalid', 'That comment is too long');
  }
  try {
    const round = await claimFinishedRound(postId, userId);
    if (!round) return fail(c, 'not_found', 'This score was already shared');
    try {
      await postScoreReply(postId, text);
    } catch (error) {
      // Nothing was posted, so let them try again.
      await saveFinishedRound(postId, userId, round);
      throw error;
    }
    return c.json<CommentScoreResponse>({ type: 'scoreCommented' });
  } catch (error) {
    console.error(`Score comment failed for ${userId} on ${postId}:`, error);
    return fail(c, 'server', 'Could not post your comment. Try again.');
  }
});
