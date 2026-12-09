import { useEffect, useMemo, useState } from 'react';
import type { CourseDefinition } from '../../shared/types/course';
import type { ShotRecord } from '../../shared/api';
import { scoreLabel } from '../../shared/course/rules';
import { GameCanvas } from '../components/GameCanvas';
import {
  ReviewDecisionForm,
  type ReviewVerdict,
} from '../components/ReviewDecisionForm';
import { PhysicsLoading } from '../components/PhysicsLoading';
import { RoundTimer } from '../components/RoundTimer';
import { ZoomControls } from '../components/ZoomControls';
import { ZoomController } from '../game/engine/ZoomController';
import { GameSession } from '../game/logic/GameSession';
import { useGameSnapshot } from '../hooks/useGameSnapshot';

export type VerifiedRun = {
  shots: ShotRecord[];
  penalties: number;
  strokes: number;
};

type TestPlayProps = {
  course: CourseDefinition;
  onExit: () => void;
  /** Called when the creator sinks the ball, with the winning run. */
  onVerified?: (run: VerifiedRun) => void;
  /** Offered once the ball is sunk; leave out if they can't publish. */
  onPublish?: (() => void) | undefined;
  /** Set when a moderator tries someone else's course. */
  review?: { author: string; creatorStrokes: number };
  /** A course waiting for review: decide when the round ends. */
  decision?: ReviewDecision;
};

export type ReviewDecision = {
  busy: boolean;
  onDecide: (verdict: ReviewVerdict, remarks: string) => void;
};

const chip =
  'rounded-2xl bg-white/90 shadow-lg shadow-sky-900/20 backdrop-blur';

/**
 * Plays the draft in the real engine. Local only: no rounds are started and
 * nothing is submitted to any leaderboard.
 */
export const TestPlay = ({
  course,
  onExit,
  onVerified,
  onPublish,
  review,
  decision,
}: TestPlayProps) => {
  const session = useMemo(() => new GameSession(course), [course]);
  const [zoom] = useState(() => new ZoomController());
  const snapshot = useGameSnapshot(session);

  useEffect(
    () =>
      session.onEvent((event) => {
        if (event.type === 'holed') {
          onVerified?.({
            shots: event.shots,
            penalties: event.penalties,
            strokes: event.shots.length + event.penalties,
          });
        }
      }),
    [session, onVerified]
  );

  const { result } = snapshot;
  const canPublish = onPublish !== undefined && result?.holed === true;
  return (
    <div className="absolute inset-0 z-20 overflow-hidden bg-[#2fa6d9] select-none">
      <GameCanvas course={course} session={session} zoom={zoom} />

      <div className="pointer-events-none absolute inset-x-0 top-0 flex items-start justify-between gap-2 p-3 pt-[max(0.75rem,env(safe-area-inset-top))]">
        <div
          className={`${chip} flex min-w-0 items-stretch ${
            review
              ? 'gap-5 px-5 py-1.5 sm:gap-7 sm:px-6 desktop:gap-9 desktop:px-8 desktop:py-2.5'
              : 'gap-2 px-2.5 py-1.5 sm:gap-3 sm:px-3 desktop:gap-4 desktop:px-5 desktop:py-2.5'
          }`}
        >
          {/* Reviewers already know which course: just the numbers. */}
          {review ? null : (
            <>
              <div className="min-w-0">
                <p className="truncate text-[10px] font-bold tracking-wide text-amber-600 uppercase sm:tracking-widest">
                  Test · Par {course.par}
                </p>
                <p className="max-w-[9rem] truncate text-sm sm:max-w-[16rem] desktop:text-lg font-extrabold text-slate-800">
                  {course.name}
                </p>
              </div>
              <div className="w-px bg-slate-200" />
            </>
          )}
          <div className="text-center">
            <p className="text-[10px] font-bold tracking-widest text-slate-500 uppercase">
              Strokes
            </p>
            <p className="text-lg leading-tight font-black text-slate-800 tabular-nums desktop:text-2xl">
              {snapshot.strokes}
            </p>
          </div>
          <div className="text-center">
            <p className="text-[10px] font-bold tracking-widest text-slate-500 uppercase">
              Time
            </p>
            <RoundTimer
              startedAt={snapshot.startedAt}
              finalMs={result?.elapsedMs ?? null}
              className="text-lg leading-tight font-black text-slate-800 tabular-nums desktop:text-2xl"
            />
          </div>
        </div>
        <button
          type="button"
          onClick={onExit}
          className="pointer-events-auto shrink-0 rounded-full bg-slate-800 whitespace-nowrap px-4 py-2 text-sm font-bold text-white shadow-lg hover:bg-slate-700"
        >
          ← {review ? 'Back' : 'Editor'}
        </button>
      </div>

      {snapshot.phase === 'loading' ? (
        <div
          className={`${chip} absolute bottom-4 left-1/2 -translate-x-1/2 px-4 py-2 text-sm font-semibold whitespace-nowrap text-slate-700`}
        >
          <PhysicsLoading />
        </div>
      ) : null}

      {snapshot.phase === 'error' ? (
        <p
          className={`${chip} absolute bottom-4 left-1/2 -translate-x-1/2 px-4 py-2 text-sm`}
        >
          {snapshot.errorMessage}
        </p>
      ) : null}

      <ZoomControls zoom={zoom} />

      {result ? (
        <div className="absolute inset-0 flex items-center justify-center bg-sky-950/30 p-4 backdrop-blur-[2px]">
          <div
            role="dialog"
            aria-labelledby="test-result"
            className="animate-notice-in max-h-full w-full max-w-xs overflow-y-auto rounded-3xl roomy:max-w-sm bg-white p-6 text-center shadow-2xl"
          >
            <p className="text-xs font-bold tracking-widest text-emerald-600 uppercase">
              {!result.holed
                ? 'Out of strokes'
                : review
                  ? 'Hole complete'
                  : 'Course verified ✓'}
            </p>
            <h2
              id="test-result"
              className="mt-1 text-2xl font-black text-slate-800"
            >
              {result.holed
                ? scoreLabel(result.strokes, result.par)
                : 'Not sunk yet'}
            </h2>
            {review ? null : (
              <p className="mt-2 text-sm text-slate-600">
                {result.holed
                  ? `You sank it in ${result.strokes}. Players will know it can be done.`
                  : 'A course has to be beaten by its creator before it can be published.'}
              </p>
            )}
            <div className="mt-5 flex flex-col gap-2">
              {decision && review ? (
                <div className="mb-2">
                  <ReviewDecisionForm
                    author={review.author}
                    busy={decision.busy}
                    verdicts={['approve', 'reject']}
                    onDecide={decision.onDecide}
                  />
                </div>
              ) : null}
              {canPublish ? (
                <button
                  type="button"
                  autoFocus
                  onClick={onPublish}
                  className="mb-1 w-full rounded-full bg-emerald-600 py-3 font-extrabold text-white shadow-[0_4px_0_#047857] hover:bg-emerald-500"
                >
                  Publish
                </button>
              ) : null}
              <button
                type="button"
                autoFocus={!canPublish && !decision}
                onClick={onExit}
                className={
                  canPublish || decision
                    ? 'w-full rounded-full bg-slate-100 py-2.5 font-bold text-slate-700 hover:bg-slate-200'
                    : 'w-full rounded-full bg-orange-500 py-3 font-extrabold text-white shadow-[0_4px_0_#c2410c] hover:bg-orange-400'
                }
              >
                {review ? 'Back to review' : 'Back to editor'}
              </button>
              <button
                type="button"
                onClick={session.restart}
                className="w-full rounded-full bg-slate-100 py-2.5 font-bold text-slate-700 hover:bg-slate-200"
              >
                Try again
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
};
