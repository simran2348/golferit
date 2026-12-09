import { Hono, type Context } from 'hono';
import { context, reddit } from '@devvit/web/server';
import type {
  DraftResponse,
  ErrorCode,
  ErrorResponse,
  PublishResponse,
  SaveDraftResponse,
  SubmitDailyResponse,
} from '../../shared/api';
import { dailyPostData, type CommunityCourse } from '../../shared/daily';
import { parseDesign } from '../../shared/editor/design';
import { loadDraft, saveDraft } from '../services/drafts';
import { fitsInPost, validatePublish } from '../services/publishValidation';
import {
  publishCooldownLeft,
  publishCommunityCourse,
} from '../services/publishing';
import { notifyModerators } from '../services/reviewMessages';
import { hasPending, submitForDaily } from '../services/submissions';

export const editor = new Hono();

const fail = (c: Context, code: ErrorCode, message: string) =>
  c.json<ErrorResponse>(
    { status: 'error', code, message },
    code === 'unauthenticated'
      ? 401
      : code === 'forbidden'
        ? 403
        : code === 'invalid'
          ? 400
          : 500
  );

editor.get('/draft', async (c) => {
  const { userId } = context;
  if (!userId) return fail(c, 'unauthenticated', 'Log in to save drafts');
  try {
    const [design, dailyPending] = await Promise.all([
      loadDraft(userId),
      hasPending(userId),
    ]);
    return c.json<DraftResponse>({ type: 'draft', design, dailyPending });
  } catch (error) {
    console.error('Draft load failed:', error);
    return fail(c, 'server', 'Could not load your draft');
  }
});

/**
 * Save the work-in-progress design. Only the structure is checked here; a
 * draft may be unfinished. Full course rules run when testing/publishing.
 */
editor.put('/draft', async (c) => {
  const { userId } = context;
  if (!userId) return fail(c, 'unauthenticated', 'Log in to save drafts');
  let body: unknown;
  try {
    body = await c.req.json();
  } catch {
    return fail(c, 'invalid', 'Body must be JSON');
  }
  const design =
    typeof body === 'object' && body !== null && 'design' in body
      ? parseDesign(body.design)
      : null;
  if (!design) return fail(c, 'invalid', 'Malformed design');
  try {
    await saveDraft(userId, design);
    return c.json<SaveDraftResponse>({
      type: 'draftSaved',
      savedAt: Date.now(),
    });
  } catch (error) {
    console.error('Draft save failed:', error);
    return fail(c, 'server', 'Could not save your draft');
  }
});

/**
 * Publish a design as a community post. The server rebuilds the course and
 * checks the creator's winning test run against it; nothing from the client
 * is trusted as-is.
 */
editor.post('/publish', async (c) => {
  const { userId } = context;
  if (!userId) return fail(c, 'unauthenticated', 'Log in to publish');
  let body: unknown;
  try {
    body = await c.req.json();
  } catch {
    return fail(c, 'invalid', 'Body must be JSON');
  }
  const valid = validatePublish(body);
  if (typeof valid === 'string') return fail(c, 'invalid', valid);
  try {
    const wait = await publishCooldownLeft(userId);
    if (wait > 0) {
      return fail(
        c,
        'invalid',
        `You can publish again in ${Math.ceil(wait / 60_000)} min`
      );
    }
    const author = await reddit.getCurrentUsername();
    if (!author) return fail(c, 'unauthenticated', 'Log in to publish');
    const post = await publishCommunityCourse(
      userId,
      author,
      valid.design,
      valid.strokes
    );
    console.log(`Published ${post.postId} by ${author}`);
    return c.json<PublishResponse>({ type: 'published', ...post });
  } catch (error) {
    console.error(`Publish failed for ${userId}:`, error);
    return fail(
      c,
      'server',
      'Could not publish your course. Make sure your account can post in this community, then try again.'
    );
  }
});

/**
 * Offer a course as a daily challenge. Same checks as publishing, but nothing
 * is posted: it waits for a moderator.
 */
editor.post('/submit-daily', async (c) => {
  const { userId } = context;
  if (!userId) return fail(c, 'unauthenticated', 'Log in to submit');
  let body: unknown;
  try {
    body = await c.req.json();
  } catch {
    return fail(c, 'invalid', 'Body must be JSON');
  }
  const valid = validatePublish(body);
  if (typeof valid === 'string') return fail(c, 'invalid', valid);
  try {
    const author = await reddit.getCurrentUsername();
    if (!author) return fail(c, 'unauthenticated', 'Log in to submit');
    const course: CommunityCourse = {
      design: valid.design,
      author,
      creatorStrokes: valid.strokes,
    };
    // Check now, with a generous number, so it can't fail on its day.
    const asDaily = dailyPostData('2000-01-01', 999_999, course);
    if (!fitsInPost(asDaily)) {
      return fail(c, 'invalid', 'This course is too big. Remove some items.');
    }
    if (!(await submitForDaily(userId, course))) {
      return fail(c, 'invalid', 'You already have a course waiting for review');
    }
    await notifyModerators(course);
    console.log(`Daily submission from ${author}`);
    return c.json<SubmitDailyResponse>({ type: 'dailySubmitted' });
  } catch (error) {
    console.error(`Daily submission failed for ${userId}:`, error);
    return fail(c, 'server', 'Could not submit your course');
  }
});
