import { context } from '@devvit/web/server';
import type { CourseDefinition } from '../../shared/types/course';
import { playablePost, type GolferitPostData } from '../../shared/daily';

/**
 * This post's data and course, from the `postData` the app set at creation
 * (read from the trusted request context). Null for posts with nothing to
 * play: ones made on the removed built-in holes.
 */
export const getCurrentPost = (): {
  post: GolferitPostData;
  course: CourseDefinition;
} | null => playablePost(context.postData);
