import { exitExpandedMode, getWebViewMode } from '@devvit/web/client';
import { useState } from 'react';
import { scoreComment } from '../../shared/scoreComment';
import type { CourseDefinition } from '../../shared/types/course';
import { formatDuration } from '../../shared/scoring';
import type { GolferitPostData } from '../../shared/daily';
import type { GameResult } from '../game/logic/GameSession';
import type {
  ScoreboardState,
  SubmissionState,
} from '../services/ScoreboardStore';
import { ApiError, commentScore } from '../services/api';
import { LeaderboardList } from './LeaderboardList';

type ResultCardProps = {
  result: GameResult;
  course: CourseDefinition;
  post: GolferitPostData;
  scoreboard: ScoreboardState;
  onPlayAgain: () => void;
};

const isExpanded = (): boolean => {
  try {
    return getWebViewMode() === 'expanded';
  } catch {
    return false;
  }
};

const relativeToPar = (strokes: number, par: number): string => {
  const diff = strokes - par;
  if (diff === 0) return 'Even par';
  return diff < 0 ? `${-diff} under par` : `${diff} over par`;
};

const SaveStatus = ({
  submission,
  post,
}: {
  submission: SubmissionState;
  post: GolferitPostData;
}) => {
  switch (submission.status) {
    case 'idle':
      return null;
    case 'saving':
      return <p className="text-sm text-slate-500">Saving your score…</p>;
    case 'unauthenticated':
      return (
        <p className="text-sm text-slate-500">
          Log in to Reddit to save your score.
        </p>
      );
    case 'error':
      return <p className="text-sm text-red-600">{submission.message}</p>;
    case 'saved': {
      const { result } = submission;
      const me = result.leaderboard.me;
      return (
        <div className="flex flex-col gap-1">
          <p className="text-sm font-semibold text-emerald-700">
            {!result.ranked
              ? 'This is your own course, so your score isn’t ranked.'
              : result.isPersonalBest
                ? '★ New personal best! '
                : 'Score saved. '}
            {me
              ? `Rank #${me.rank} of ${result.leaderboard.totalPlayers}`
              : null}
          </p>
          {result.countedForStreak && result.streak ? (
            <p className="text-sm font-bold text-orange-600">
              🔥 {result.streak.current}-day streak
              {result.streak.current >= result.streak.best &&
              result.streak.current > 1
                ? ' (your best!)'
                : ''}
            </p>
          ) : post.kind === 'daily' ? (
            <p className="text-xs text-slate-500">
              Streaks count on the day&apos;s challenge only.
            </p>
          ) : null}
        </div>
      );
    }
  }
};

/** Shows the exact comment, then posts it as the player when they tap. */
const CommentScore = ({ text }: { text: string }) => {
  const [state, setState] = useState<'idle' | 'posting' | 'posted'>('idle');
  const [error, setError] = useState<string | null>(null);

  const post = async () => {
    setState('posting');
    setError(null);
    try {
      await commentScore();
      setState('posted');
    } catch (caught) {
      setState('idle');
      setError(
        caught instanceof ApiError && caught.code !== 'network'
          ? caught.message
          : 'Could not post your comment. Try again.'
      );
    }
  };

  return (
    <div className="rounded-2xl border-2 border-slate-100 p-3">
      <div className="flex items-center gap-3 text-left">
        <p className="min-w-0 flex-1 text-sm text-slate-700">{text}</p>
        <button
          type="button"
          disabled={state !== 'idle'}
          onClick={() => void post()}
          className={`shrink-0 rounded-full px-4 py-2 text-sm font-bold ${
            state === 'posted'
              ? 'bg-emerald-100 text-emerald-800'
              : 'bg-slate-800 text-white enabled:hover:bg-slate-700 disabled:opacity-60'
          }`}
        >
          {state === 'posted'
            ? 'Commented ✓'
            : state === 'posting'
              ? 'Posting…'
              : 'Comment'}
        </button>
      </div>
      {error ? (
        <p role="alert" className="mt-2 text-left text-xs text-red-600">
          {error}
        </p>
      ) : null}
    </div>
  );
};

export const ResultCard = ({
  result,
  course,
  post,
  scoreboard,
  onPlayAgain,
}: ResultCardProps) => {
  const { submission, leaderboard } = scoreboard;
  // Prefer the server-measured (official) time once the score is saved.
  const official = submission.status === 'saved' ? submission.result : null;
  const timeMs = official?.timeMs ?? result.elapsedMs;
  // Back to the post in the feed; only possible from the expanded view.
  const [canExit] = useState(() => isExpanded());

  return (
    <div className="absolute inset-0 flex items-center justify-center bg-sky-950/30 p-4 backdrop-blur-[2px]">
      <div
        role="dialog"
        aria-labelledby="result-title"
        className="animate-notice-in flex max-h-full w-full max-w-sm roomy:max-w-md flex-col overflow-hidden rounded-3xl bg-white text-center shadow-2xl shadow-sky-950/30"
      >
        {/* Scrolls on small screens; Play again stays in reach below. */}
        <div className="thin-scrollbar flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto p-5 pb-4 sm:p-6 sm:pb-4">
          <div>
            <p className="text-xs font-bold tracking-widest text-emerald-600 uppercase">
              {result.holed ? 'Hole complete' : 'Out of strokes'}
            </p>
            <h2
              id="result-title"
              className="mt-1 text-3xl font-black tracking-tight text-slate-800"
            >
              {result.label}
            </h2>
          </div>

          <div className="grid grid-cols-2 gap-2">
            <div className="rounded-2xl bg-slate-50 py-2">
              <p className="text-[10px] font-bold tracking-widest text-slate-400 uppercase">
                Strokes
              </p>
              <p className="text-2xl font-black text-slate-800 tabular-nums">
                {result.strokes}
              </p>
              <p className="text-xs text-slate-500">
                {result.holed
                  ? relativeToPar(result.strokes, result.par)
                  : `Par ${result.par}`}
              </p>
            </div>
            <div className="rounded-2xl bg-slate-50 py-2">
              <p className="text-[10px] font-bold tracking-widest text-slate-400 uppercase">
                Time
              </p>
              <p className="text-2xl font-black text-slate-800 tabular-nums">
                {formatDuration(timeMs)}
              </p>
              <p className="text-xs text-slate-500">
                {official ? 'Official' : 'First putt to cup'}
              </p>
            </div>
          </div>

          {result.holed ? (
            <SaveStatus submission={submission} post={post} />
          ) : null}

          {official ? (
            <CommentScore
              text={scoreComment(course, official.strokes, official.timeMs)}
            />
          ) : null}

          {leaderboard && leaderboard.entries.length > 0 ? (
            <div className="text-left">
              <p className="mb-1 text-xs font-bold tracking-widest text-slate-400 uppercase">
                Top 10
              </p>
              <LeaderboardList leaderboard={leaderboard} topOnly />
            </div>
          ) : null}
        </div>
        <div className="flex shrink-0 gap-2 px-5 pt-1 pb-5 sm:px-6 sm:pb-6">
          {canExit ? (
            <button
              type="button"
              onClick={(event) => exitExpandedMode(event.nativeEvent)}
              className="shrink-0 cursor-pointer rounded-full bg-slate-100 px-5 py-3 text-base font-extrabold text-slate-700 shadow-[0_4px_0_#cbd5e1] transition hover:bg-slate-200 active:translate-y-1 active:shadow-[0_1px_0_#cbd5e1]"
            >
              Exit
            </button>
          ) : null}
          <button
            type="button"
            autoFocus
            onClick={onPlayAgain}
            className="min-w-0 flex-1 cursor-pointer rounded-full bg-orange-500 py-3 text-base font-extrabold text-white shadow-[0_4px_0_#c2410c] transition hover:bg-orange-400 active:translate-y-1 active:shadow-[0_1px_0_#c2410c]"
          >
            Play again
          </button>
        </div>
      </div>
    </div>
  );
};
