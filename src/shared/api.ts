import type { CommunityCourse, GolferitPostData } from './daily';
import type { CourseDesign } from './editor/design';

export type StreakInfo = {
  /** Consecutive UTC days with a completed daily challenge (0 if broken). */
  current: number;
  best: number;
  playedToday: boolean;
};

export type InitResponse = {
  type: 'init';
  postId: string;
  /** Resolved server-side from trusted Devvit context; null when logged out. */
  username: string | null;
  /** Null if this post has no playable course (a removed built-in hole). */
  post: GolferitPostData | null;
  /** Viewer's best on this post; null if none or logged out. */
  best: ScoreEntry | null;
  /** Null when logged out. */
  streak: StreakInfo | null;
  /**
   * Show the Join button: logged in, not a moderator, and not yet joined
   * through it.
   */
  canJoin: boolean;
};

/** The player joined the subreddit (or already was a member). */
export type JoinResponse = { type: 'joined' };

export type ErrorCode =
  | 'unauthenticated'
  /** Logged in, but not allowed (moderators only). */
  | 'forbidden'
  | 'invalid'
  | 'not_found'
  | 'server';

export type ErrorResponse = {
  status: 'error';
  code: ErrorCode;
  message: string;
};

/** One putt, as recorded by the client. Enough to replay the round later. */
export type ShotRecord = {
  /** Simulation clock (seconds) when the shot was taken: poses moving obstacles. */
  t: number;
  /** Ball position at the moment of the shot. */
  x: number;
  z: number;
  /** Unit direction on the XZ plane. */
  dx: number;
  dz: number;
  /** 0..1 */
  power: number;
};

export type StartRoundResponse = {
  type: 'roundStarted';
  roundId: string;
};

export type SubmitRoundRequest = {
  roundId: string;
  shots: ShotRecord[];
  penalties: number;
};

export type ScoreEntry = {
  rank: number;
  username: string;
  strokes: number;
  /** Server-measured completion time. */
  timeMs: number;
};

export type LeaderboardResponse = {
  type: 'leaderboard';
  entries: ScoreEntry[];
  /** The viewer's best on this post, or null if none / logged out. */
  me: ScoreEntry | null;
  totalPlayers: number;
};

export type SubmitRoundResponse = {
  type: 'roundSubmitted';
  /** Official (server-validated) result of this round. */
  strokes: number;
  timeMs: number;
  isPersonalBest: boolean;
  /** False for creators on their own daily: streak only, no leaderboard. */
  ranked: boolean;
  leaderboard: LeaderboardResponse;
  streak: StreakInfo | null;
  /** True when this round counted toward the daily streak. */
  countedForStreak: boolean;
};

/** Longest score comment a player can post. */
export const SCORE_COMMENT_MAX_LENGTH = 500;

/** The player's own words about their last finished round. */
export type CommentScoreRequest = {
  text: string;
};

/** Posted as a reply under the post's pinned score thread. */
export type CommentScoreResponse = {
  type: 'scoreCommented';
};

/** Publish a verified editor design as a community post. */
export type PublishRequest = {
  design: CourseDesign;
  /** The creator's winning test run, checked against the design. */
  shots: ShotRecord[];
  penalties: number;
};

export type PublishResponse = {
  type: 'published';
  postId: string;
  url: string;
};

export type DraftResponse = {
  type: 'draft';
  /** Null when the user hasn't saved a draft yet. */
  design: CourseDesign | null;
  /** The user already has a course waiting for daily review. */
  dailyPending: boolean;
};

export type SaveDraftResponse = {
  type: 'draftSaved';
  savedAt: number;
};

/** Same body as PublishRequest, sent to the moderators instead of posted. */
export type SubmitDailyResponse = {
  type: 'dailySubmitted';
};

/** Longest remarks a moderator can send with a decision. */
export const REVIEW_REMARKS_MAX_LENGTH = 300;

/** A player's course offered as a daily challenge. */
export type CourseSubmission = CommunityCourse & {
  id: string;
  submittedAt: number;
};

/** Drives the splash button; everyone but moderators gets `false, 0`. */
export type ReviewStatusResponse = {
  type: 'reviewStatus';
  moderator: boolean;
  pending: number;
};

export type ReviewListResponse = {
  type: 'reviewList';
  /** Waiting for a decision, oldest first. */
  pending: CourseSubmission[];
  /** Approved, in the order they will be posted. */
  queue: CourseSubmission[];
};

/** `remove` takes an approved course back out of the queue. */
export type ReviewAction = 'approve' | 'reject' | 'remove';

export type ReviewDecisionRequest = {
  id: string;
  action: ReviewAction;
  /** Moderator's remarks, sent to the creator with an approval or rejection. */
  reason?: string;
};

export type ReviewDecisionResponse = {
  type: 'reviewDecided';
  /** Whether the creator could be messaged (never for `remove`). */
  notified: boolean;
};
