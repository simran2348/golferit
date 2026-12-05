import { scoreLabel } from './course/rules';
import { formatDuration } from './scoring';

/**
 * The comment a player can post about a round. Shared so the popup previews
 * exactly what the server posts.
 */
export const scoreComment = (
  course: { name: string; par: number },
  strokes: number,
  timeMs: number
): string =>
  `⛳ ${course.name}: ${strokes} ${strokes === 1 ? 'stroke' : 'strokes'} (par ${course.par}) in ${formatDuration(timeMs)}. ${scoreLabel(strokes, course.par)}`;
