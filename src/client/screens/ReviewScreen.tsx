import { showToast } from '@devvit/web/client';
import { lazy, Suspense, useCallback, useEffect, useState } from 'react';
import {
  REJECT_REASON_MAX_LENGTH,
  type CourseSubmission,
  type ReviewAction,
} from '../../shared/api';
import { buildCommunityCourse } from '../../shared/daily';
import { DesignMap } from '../editor/DesignMap';
import { ApiError, decideReview, fetchReviewList } from '../services/api';

// The 3D engine and physics load only when a course is played.
const TestPlay = lazy(() =>
  import('../editor/TestPlay').then((m) => ({ default: m.TestPlay }))
);

type ReviewState =
  | { status: 'loading' }
  | { status: 'error'; message: string }
  | { status: 'ready'; pending: CourseSubmission[]; queue: CourseSubmission[] };

const DONE: Record<ReviewAction, string> = {
  approve: 'Approved and added to the queue.',
  reject: 'Rejected.',
  remove: 'Removed from the queue.',
};

const messageOf = (error: unknown, fallback: string) =>
  error instanceof ApiError && error.code !== 'network'
    ? error.message
    : fallback;

const plain =
  'rounded-full bg-slate-100 px-3 py-2 text-sm font-bold text-slate-700 hover:bg-slate-200 disabled:opacity-50';
const danger =
  'rounded-full bg-red-50 px-3 py-2 text-sm font-bold text-red-700 hover:bg-red-100 disabled:opacity-50';

type CourseCardProps = {
  course: CourseSubmission;
  /** Place in the queue, for approved courses. */
  position?: number;
  busy: boolean;
  onPlay: () => void;
  onDecide: (action: ReviewAction) => void;
};

const CourseCard = ({
  course,
  position,
  busy,
  onPlay,
  onDecide,
}: CourseCardProps) => (
  <li className="flex gap-3 rounded-2xl bg-white p-3 shadow-lg shadow-sky-900/15">
    <DesignMap
      design={course.design}
      width={80}
      height={112}
      className="shrink-0 overflow-hidden rounded-lg"
    />
    <div className="flex min-w-0 flex-1 flex-col justify-between gap-2">
      <div>
        <h3 className="truncate text-lg leading-tight font-extrabold text-slate-800">
          {position ? `${position}. ` : ''}
          {course.design.name}
        </h3>
        <p className="truncate text-sm text-slate-600">u/{course.author}</p>
        <p className="text-xs text-slate-500">
          Par {course.design.par} · creator took {course.creatorStrokes}
        </p>
      </div>
      <div className="flex flex-wrap gap-1.5">
        <button type="button" onClick={onPlay} className={plain}>
          ▶ Play
        </button>
        {position ? (
          <button
            type="button"
            disabled={busy}
            onClick={() => onDecide('remove')}
            className={danger}
          >
            Remove
          </button>
        ) : (
          <>
            <button
              type="button"
              disabled={busy}
              onClick={() => onDecide('approve')}
              className="rounded-full bg-emerald-600 px-3 py-2 text-sm font-bold text-white hover:bg-emerald-500 disabled:opacity-50"
            >
              Approve
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={() => onDecide('reject')}
              className={danger}
            >
              Reject
            </button>
          </>
        )}
      </div>
    </div>
  </li>
);

type RejectDialogProps = {
  course: CourseSubmission;
  busy: boolean;
  onReject: (reason: string) => void;
  onClose: () => void;
};

const RejectDialog = ({
  course,
  busy,
  onReject,
  onClose,
}: RejectDialogProps) => {
  const [reason, setReason] = useState('');
  return (
    <div className="absolute inset-0 z-10 flex items-center justify-center bg-sky-950/40 p-4 backdrop-blur-[2px]">
      <div
        role="dialog"
        aria-labelledby="reject-title"
        className="animate-notice-in w-full max-w-sm rounded-3xl bg-white p-5 shadow-2xl sm:p-6"
      >
        <h2
          id="reject-title"
          className="truncate text-xl font-black text-slate-800"
        >
          Reject {course.design.name}?
        </h2>
        <label className="mt-3 block text-sm text-slate-600">
          Reason for u/{course.author} (optional)
          <textarea
            autoFocus
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            maxLength={REJECT_REASON_MAX_LENGTH}
            rows={3}
            className="mt-1 block w-full resize-none rounded-xl border-2 border-slate-200 px-3 py-2 text-base text-slate-800 outline-none focus:border-sky-500"
          />
        </label>
        <div className="mt-4 flex justify-end gap-2">
          <button
            type="button"
            disabled={busy}
            onClick={onClose}
            className={plain}
          >
            Cancel
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={() => onReject(reason)}
            className="rounded-full bg-red-600 px-4 py-2 text-sm font-bold text-white hover:bg-red-500 disabled:opacity-50"
          >
            Reject
          </button>
        </div>
      </div>
    </div>
  );
};

/** Moderators play, approve and reject courses offered as dailies. */
export const ReviewScreen = () => {
  const [state, setState] = useState<ReviewState>({ status: 'loading' });
  const [playing, setPlaying] = useState<CourseSubmission | null>(null);
  const [rejecting, setRejecting] = useState<CourseSubmission | null>(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(
    () =>
      fetchReviewList().then(
        ({ pending, queue }) => setState({ status: 'ready', pending, queue }),
        (error: unknown) =>
          setState({
            status: 'error',
            message: messageOf(error, 'Could not load the courses.'),
          })
      ),
    []
  );
  useEffect(() => void load(), [load]);

  const decide = async (id: string, action: ReviewAction, reason = '') => {
    setBusy(true);
    try {
      const { notified } = await decideReview({ id, action, reason });
      showToast(
        action === 'remove' || notified
          ? DONE[action]
          : `${DONE[action]} The creator couldn't be messaged.`
      );
    } catch (error) {
      showToast(messageOf(error, 'Could not save that. Try again.'));
    }
    setRejecting(null);
    // Also after an error: another moderator may have decided already.
    await load();
    setBusy(false);
  };

  const playingCourse = playing && buildCommunityCourse(playing.design);

  const section = (
    title: string,
    empty: string,
    courses: CourseSubmission[],
    queued: boolean
  ) => (
    <section>
      <h2 className="mb-2 text-sm font-extrabold text-sky-950">
        {title} ({courses.length})
      </h2>
      {courses.length === 0 ? (
        <p className="rounded-2xl bg-white/60 px-4 py-5 text-sm font-medium text-sky-950/80">
          {empty}
        </p>
      ) : (
        <ul className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          {courses.map((course, i) => (
            <CourseCard
              key={course.id}
              course={course}
              {...(queued ? { position: i + 1 } : {})}
              busy={busy}
              onPlay={() => setPlaying(course)}
              onDecide={(action) =>
                action === 'reject'
                  ? setRejecting(course)
                  : void decide(course.id, action)
              }
            />
          ))}
        </ul>
      )}
    </section>
  );

  return (
    <main className="relative h-full bg-gradient-to-b from-sky-300 to-sky-500">
      <div className="h-full overflow-y-auto">
        <div className="mx-auto flex max-w-4xl flex-col gap-6 p-4 pt-[max(1rem,env(safe-area-inset-top))] pb-[max(1rem,env(safe-area-inset-bottom))] sm:p-6">
          <header>
            <h1 className="text-2xl font-black text-white drop-shadow-[0_2px_0_rgba(12,74,110,0.35)]">
              Review courses
            </h1>
            <p className="mt-1 text-sm font-medium text-sky-950/80">
              Approved courses take turns with the built-in holes as the daily
              challenge.
            </p>
          </header>
          {state.status === 'loading' ? (
            <p className="text-sm font-medium text-sky-950/80">Loading…</p>
          ) : state.status === 'error' ? (
            <div className="flex flex-col items-start gap-3 rounded-2xl bg-white p-4">
              <p className="text-sm text-slate-700">{state.message}</p>
              <button
                type="button"
                onClick={() => void load()}
                className={plain}
              >
                Try again
              </button>
            </div>
          ) : (
            <>
              {section(
                'Waiting for review',
                'Nothing to review right now.',
                state.pending,
                false
              )}
              {section(
                'Approved, next up first',
                'No approved courses yet. Dailies use the built-in holes.',
                state.queue,
                true
              )}
            </>
          )}
        </div>
      </div>

      {rejecting ? (
        <RejectDialog
          course={rejecting}
          busy={busy}
          onReject={(reason) => void decide(rejecting.id, 'reject', reason)}
          onClose={() => setRejecting(null)}
        />
      ) : null}

      {playing && playingCourse ? (
        <Suspense
          fallback={
            <div className="absolute inset-0 z-20 flex items-center justify-center bg-[#2fa6d9] font-bold text-white">
              Loading 3D…
            </div>
          }
        >
          <TestPlay
            course={playingCourse}
            onExit={() => setPlaying(null)}
            review={playing}
          />
        </Suspense>
      ) : null}
    </main>
  );
};
