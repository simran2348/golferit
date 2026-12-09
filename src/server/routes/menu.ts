import { Hono, type Context } from 'hono';
import type { UiResponse } from '@devvit/web/shared';
import { context } from '@devvit/web/server';
import { utcDateKey } from '../../shared/daily';
import {
  ensureDailyPost,
  isDailyPaused,
  isDailyStarted,
  resetDailies,
  setDailyPaused,
  startDailyPosts,
} from '../services/posts';

export const menu = new Hono();

export const goToPost = (c: Context, postId: string, toast?: string) =>
  c.json<UiResponse>(
    {
      navigateTo: `https://reddit.com/r/${context.subredditName}/comments/${postId}`,
      ...(toast ? { showToast: toast } : {}),
    },
    200
  );

/**
 * Posts today's challenge with the next approved course. The first post also
 * starts daily challenges in this subreddit (installing the app posts
 * nothing). Afterwards it's a fallback if the scheduled task hasn't run, or a
 * one-off while paused.
 */
menu.post('/daily-post', async (c) => {
  try {
    const today = utcDateKey(new Date());
    // Before posting: the "started" check also looks at today's daily.
    const wasStarted = await isDailyStarted(today);
    const [result, paused] = await Promise.all([
      ensureDailyPost(today),
      isDailyPaused(),
    ]);
    if (result.status === 'noCourse') {
      return c.json<UiResponse>(
        {
          showToast:
            'No approved course to post. Approve one in Review courses first.',
        },
        200
      );
    }
    if (!wasStarted) await startDailyPosts(today);
    const toast = !wasStarted
      ? paused
        ? 'Posted. Automatic daily posts are paused; Resume to turn them on.'
        : 'Daily challenges started! A new one posts every day at 00:00 UTC.'
      : result.status === 'exists'
        ? "Today's challenge already exists"
        : paused
          ? 'Posted. Automatic daily posts are still paused.'
          : undefined;
    return goToPost(c, result.postId, toast);
  } catch (error) {
    console.error(`Error creating daily post: ${error}`);
    return c.json<UiResponse>(
      { showToast: 'Failed to create daily challenge' },
      400
    );
  }
});

/**
 * Start over: next daily is #1, review list and queue emptied, automatic
 * posts off until the next "Post today's daily challenge".
 */
menu.post('/daily-reset', async (c) => {
  try {
    await resetDailies(utcDateKey(new Date()));
    console.log(`Daily challenges reset by ${context.userId}`);
    return c.json<UiResponse>(
      {
        showToast:
          'Daily challenges reset. The next daily will be #1; approve a course, then post it.',
      },
      200
    );
  } catch (error) {
    console.error(`Error resetting daily challenges: ${error}`);
    return c.json<UiResponse>({ showToast: 'Failed to reset' }, 400);
  }
});

/** Stop the 00:00 UTC daily post until resumed. Manual posting still works. */
menu.post('/daily-pause', async (c) => {
  try {
    const changed = await setDailyPaused(true);
    return c.json<UiResponse>(
      {
        showToast: changed
          ? 'Daily challenges paused. No new posts until you resume.'
          : 'Daily challenges are already paused.',
      },
      200
    );
  } catch (error) {
    console.error(`Error pausing daily posts: ${error}`);
    return c.json<UiResponse>({ showToast: 'Failed to pause' }, 400);
  }
});

/** Also starts daily challenges if they never were (no post until 00:00). */
menu.post('/daily-resume', async (c) => {
  try {
    const unpaused = await setDailyPaused(false);
    const started = await startDailyPosts(utcDateKey(new Date()));
    return c.json<UiResponse>(
      {
        showToast: started
          ? 'Daily challenges started. First post at 00:00 UTC.'
          : unpaused
            ? 'Daily challenges resumed. Next post at 00:00 UTC.'
            : 'Daily challenges are already running.',
      },
      200
    );
  } catch (error) {
    console.error(`Error resuming daily posts: ${error}`);
    return c.json<UiResponse>({ showToast: 'Failed to resume' }, 400);
  }
});
