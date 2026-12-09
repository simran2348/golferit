import type { ReactNode } from 'react';
import type { CourseDefinition } from '../../shared/types/course';
import { formatDuration } from '../../shared/scoring';
import { postLabel, type GolferitPostData } from '../../shared/daily';
import type { StreakInfo } from '../../shared/api';
import type { GameSnapshot } from '../game/logic/GameSession';
import type { PlayerState } from '../hooks/usePlayer';
import type { ScoreboardState } from '../services/ScoreboardStore';
import { Icon360 } from './Icon360';
import { PhysicsLoading } from './PhysicsLoading';
import { RoundTimer } from './RoundTimer';

type HudProps = {
  course: CourseDefinition;
  post: GolferitPostData;
  player: PlayerState;
  snapshot: GameSnapshot;
  scoreboard: ScoreboardState;
  onOpenLeaderboard: () => void;
  onOpenPreview: () => void;
};

const statusMessage = (snapshot: GameSnapshot): ReactNode => {
  switch (snapshot.phase) {
    case 'loading':
      return <PhysicsLoading />;
    case 'error':
      return snapshot.errorMessage;
    case 'aiming':
      return snapshot.strokes === 0
        ? 'Press anywhere, pull back, release to putt'
        : null;
    case 'rolling':
    case 'complete':
      return null;
  }
};

const chip =
  'rounded-2xl bg-white/90 shadow-lg shadow-sky-900/20 backdrop-blur';

/** Read-only overlay. pointer-events-none so it never blocks the canvas. */
/** Latest known streak: from the last saved round, else from init. */
const currentStreak = (
  player: PlayerState,
  scoreboard: ScoreboardState
): StreakInfo | null => {
  const { submission } = scoreboard;
  if (submission.status === 'saved') return submission.result.streak;
  return player.status === 'ready' ? player.streak : null;
};

export const Hud = ({
  course,
  post,
  player,
  snapshot,
  scoreboard,
  onOpenLeaderboard,
  onOpenPreview,
}: HudProps) => {
  const status = statusMessage(snapshot);
  const best = scoreboard.leaderboard?.me ?? null;
  const streak = currentStreak(player, scoreboard);
  return (
    <div className="pointer-events-none absolute inset-0 flex flex-col justify-between p-3 pt-[max(0.75rem,env(safe-area-inset-top))] pb-[max(0.75rem,env(safe-area-inset-bottom))] sm:p-4 desktop:p-6">
      {/* [course / strokes | time]        [🏆]
                                  [best, streak][360°] */}
      <div className="flex items-start justify-between gap-2">
        <div
          className={`${chip} flex min-w-0 flex-col px-3 py-1.5 sm:flex-row sm:items-center sm:px-4 sm:py-2 desktop:px-5 desktop:py-3`}
        >
          <div className="min-w-0">
            <p className="text-[9px] font-bold tracking-widest whitespace-nowrap text-emerald-600 uppercase sm:text-xs">
              {[postLabel(post), `Par ${course.par}`]
                .filter(Boolean)
                .join(' · ')}
            </p>
            <h1 className="truncate text-sm leading-tight font-extrabold text-slate-800 sm:text-xl desktop:text-2xl">
              {course.name}
            </h1>
          </div>
          {/* Stacked on phones, one row on bigger screens. */}
          <div className="my-1.5 h-px shrink-0 bg-slate-200 sm:mx-4 sm:my-0 sm:h-auto sm:w-px sm:self-stretch desktop:mx-5" />
          <div className="flex items-stretch gap-3 desktop:gap-5">
            <div className="flex flex-col items-center">
              <p className="text-[9px] font-bold tracking-widest text-slate-500 uppercase sm:text-[10px] desktop:text-xs">
                Strokes
              </p>
              <p className="text-base leading-tight font-black text-slate-800 tabular-nums sm:text-xl desktop:text-3xl">
                {snapshot.strokes}
              </p>
            </div>
            <div className="w-px bg-slate-200" />
            <div className="flex flex-col items-center">
              <p className="text-[9px] font-bold tracking-widest text-slate-500 uppercase sm:text-[10px] desktop:text-xs">
                Time
              </p>
              <RoundTimer
                startedAt={snapshot.startedAt}
                finalMs={snapshot.result?.elapsedMs ?? null}
                className="text-base leading-tight font-black text-slate-800 tabular-nums sm:text-xl desktop:text-3xl"
              />
            </div>
          </div>
        </div>

        <div className="flex min-w-0 flex-col items-end gap-2">
          <button
            type="button"
            onClick={onOpenLeaderboard}
            aria-label="Open leaderboard"
            className="pointer-events-auto flex h-9 w-9 shrink-0 cursor-pointer items-center justify-center rounded-full bg-amber-400 text-base shadow-lg shadow-sky-900/20 transition hover:bg-amber-300 active:scale-95 desktop:h-11 desktop:w-11 desktop:text-xl"
          >
            <span aria-hidden="true">🏆</span>
          </button>
          <div className="flex min-w-0 items-start gap-1.5">
            <div className="flex min-w-0 flex-col items-end gap-1.5">
              {best ? (
                <span className="rounded-full bg-white/80 px-2.5 py-1 text-[11px] font-semibold whitespace-nowrap text-slate-600 shadow backdrop-blur sm:text-xs desktop:px-3.5 desktop:py-1.5 desktop:text-sm">
                  Best {best.strokes} · {formatDuration(best.timeMs)} · #
                  {best.rank}
                </span>
              ) : null}
              {streak && streak.current > 0 ? (
                <span
                  className="max-w-full truncate rounded-full bg-orange-500/90 px-2.5 py-1 text-[11px] font-bold whitespace-nowrap text-white shadow backdrop-blur sm:text-xs desktop:px-3.5 desktop:py-1.5 desktop:text-sm"
                  title={`Best streak: ${streak.best} days`}
                >
                  🔥 {streak.current}-day streak
                  {streak.playedToday ? null : (
                    <span className="hidden min-[380px]:inline">
                      {' '}
                      · play today!
                    </span>
                  )}
                </span>
              ) : null}
            </div>
            {/* Under the 🏆: the course on its own, to spin and zoom. */}
            <button
              type="button"
              onClick={onOpenPreview}
              aria-label="Look around the course in 3D"
              title="Look around the course"
              className="pointer-events-auto flex h-9 w-9 shrink-0 cursor-pointer items-center justify-center rounded-full bg-white/90 text-sky-900 shadow-lg shadow-sky-900/20 backdrop-blur transition hover:bg-white active:scale-95 desktop:h-11 desktop:w-11"
            >
              <Icon360 className="h-7 w-7 desktop:h-9 desktop:w-9" />
            </button>
          </div>
        </div>
      </div>

      {snapshot.notice ? (
        <div
          // New key per notice restarts the pop-and-fade animation.
          key={snapshot.notice.id}
          className="animate-notice absolute top-1/4 left-1/2 -translate-x-1/2 rounded-full bg-sky-900/85 px-5 py-2 text-sm font-bold whitespace-nowrap text-white shadow-lg sm:text-base desktop:px-7 desktop:py-3 desktop:text-xl"
        >
          {snapshot.notice.message}
        </div>
      ) : null}

      {status ? (
        <p
          className={`${chip} max-w-[calc(100%-8rem)] self-center px-4 py-2 text-center text-xs font-semibold text-slate-700 sm:text-sm desktop:px-5 desktop:py-2.5 desktop:text-base`}
        >
          {status}
        </p>
      ) : null}
    </div>
  );
};
