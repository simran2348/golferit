import { context, reddit } from '@devvit/web/server';
import type { CourseSubmission } from '../../shared/api';
import type { CommunityCourse } from '../../shared/daily';

/**
 * Messages about daily submissions. Best effort: a failed message is logged
 * and never undoes the submission or the decision.
 */
const attempt = async (
  what: string,
  send: () => Promise<unknown>
): Promise<boolean> => {
  try {
    await send();
    return true;
  } catch (error) {
    console.error(`Could not send ${what}:`, error);
    return false;
  }
};

const quote = (text: string) =>
  text
    .split('\n')
    .map((line) => `> ${line}`)
    .join('\n');

export const notifyModerators = (course: CommunityCourse): Promise<boolean> => {
  const { postId, subredditId, subredditName } = context;
  const post = postId
    ? `[this Golferit post](https://www.reddit.com/r/${subredditName}/comments/${postId.replace(/^t3_/, '')}/)`
    : 'any Golferit post';
  return attempt('review modmail', () =>
    reddit.modMail.createModNotification({
      subject: 'Golferit: a course is waiting for review',
      bodyMarkdown: `u/${course.author} submitted **${course.design.name.trim()}** (par ${course.design.par}) as a daily challenge.\n\nOpen ${post} and tap **Review courses** to play it, then approve or reject it.`,
      subredditId,
    })
  );
};

export const notifyApproved = (course: CourseSubmission): Promise<boolean> =>
  attempt('approval message', () =>
    reddit.sendPrivateMessage({
      to: course.author,
      subject: 'Your Golferit course was approved!',
      text: `**${course.design.name.trim()}** will be a daily challenge in r/${context.subredditName}. It's in the queue and will be posted when its turn comes.\n\nYou can play it that day to keep your streak, but your score won't be on its leaderboard.`,
    })
  );

export const notifyRejected = (
  course: CourseSubmission,
  reason: string
): Promise<boolean> =>
  attempt('rejection message', () =>
    reddit.sendPrivateMessage({
      to: course.author,
      subject: 'Your Golferit course was not picked',
      text: `The moderators of r/${context.subredditName} decided not to use **${course.design.name.trim()}** as a daily challenge.${
        reason ? `\n\nTheir reason:\n\n${quote(reason)}` : ''
      }\n\nYou can submit another course, or publish this one as a community course.`,
    })
  );
