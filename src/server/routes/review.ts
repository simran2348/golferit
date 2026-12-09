import { Hono, type Context } from 'hono';
import { context } from '@devvit/web/server';
import {
  REVIEW_REMARKS_MAX_LENGTH,
  type ErrorCode,
  type ErrorResponse,
  type ReviewDecisionRequest,
  type ReviewDecisionResponse,
  type ReviewListResponse,
  type ReviewStatusResponse,
} from '../../shared/api';
import { isModerator, isModeratorCached } from '../services/moderators';
import { notifyApproved, notifyRejected } from '../services/reviewMessages';
import {
  approveSubmission,
  countPending,
  listApproved,
  listPending,
  rejectSubmission,
  removeApproved,
} from '../services/submissions';

/** Moderators deciding which player courses become daily challenges. */
export const review = new Hono();

const STATUS: Record<ErrorCode, 400 | 401 | 403 | 404 | 500> = {
  invalid: 400,
  unauthenticated: 401,
  forbidden: 403,
  not_found: 404,
  server: 500,
};

const fail = (c: Context, code: ErrorCode, message: string) =>
  c.json<ErrorResponse>({ status: 'error', code, message }, STATUS[code]);

review.get('/status', async (c) => {
  const { userId } = context;
  try {
    const moderator = userId ? await isModeratorCached(userId) : false;
    return c.json<ReviewStatusResponse>({
      type: 'reviewStatus',
      moderator,
      pending: moderator ? await countPending() : 0,
    });
  } catch (error) {
    console.error('Review status failed:', error);
    return fail(c, 'server', 'Could not check for courses to review');
  }
});

review.get('/list', async (c) => {
  try {
    if (!(await isModerator())) return fail(c, 'forbidden', 'Moderators only');
    const [pending, queue] = await Promise.all([listPending(), listApproved()]);
    return c.json<ReviewListResponse>({ type: 'reviewList', pending, queue });
  } catch (error) {
    console.error('Review list failed:', error);
    return fail(c, 'server', 'Could not load the courses');
  }
});

const parseDecision = (
  body: unknown
): Required<ReviewDecisionRequest> | null => {
  if (typeof body !== 'object' || body === null) return null;
  if (!('id' in body) || typeof body.id !== 'string') return null;
  const action = 'action' in body ? body.action : undefined;
  if (action !== 'approve' && action !== 'reject' && action !== 'remove') {
    return null;
  }
  const reason =
    'reason' in body && typeof body.reason === 'string'
      ? body.reason.trim()
      : '';
  if (reason.length > REVIEW_REMARKS_MAX_LENGTH) return null;
  return { id: body.id, action, reason };
};

review.post('/decision', async (c) => {
  let body: unknown;
  try {
    body = await c.req.json();
  } catch {
    return fail(c, 'invalid', 'Body must be JSON');
  }
  const decision = parseDecision(body);
  if (!decision) return fail(c, 'invalid', 'Malformed decision');
  const { id, action, reason } = decision;
  try {
    if (!(await isModerator())) return fail(c, 'forbidden', 'Moderators only');
    let notified = false;
    if (action === 'remove') {
      if (!(await removeApproved(id))) {
        return fail(c, 'not_found', 'That course already left the queue');
      }
    } else {
      const course = await (action === 'approve'
        ? approveSubmission(id)
        : rejectSubmission(id));
      if (!course) {
        return fail(c, 'not_found', 'Someone already reviewed that course');
      }
      notified = await (action === 'approve'
        ? notifyApproved(course, reason)
        : notifyRejected(course, reason));
    }
    console.log(`Review: ${action} ${id} by ${context.userId}`);
    return c.json<ReviewDecisionResponse>({ type: 'reviewDecided', notified });
  } catch (error) {
    console.error(`Review ${action} failed for ${id}:`, error);
    return fail(c, 'server', 'Could not save that. Try again.');
  }
});
