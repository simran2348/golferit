import { showToast } from '@devvit/web/client';
import {
  lazy,
  Suspense,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import type { CourseSubmission, ReviewAction } from '../../shared/api';
import { buildCommunityCourse } from '../../shared/daily';
import { CourseSnapshot } from '../components/CourseSnapshot';
import {
  ReviewDecisionForm,
  type ReviewVerdict,
} from '../components/ReviewDecisionForm';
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
  approve: 'Accepted and added to the daily queue.',
  reject: 'Rejected.',
  remove: 'Removed from the queue.',
};

const messageOf = (error: unknown, fallback: string) =>
  error instanceof ApiError && error.code !== 'network'
    ? error.message
    : fallback;

const pill =
  'flex-1 cursor-pointer rounded-full py-2 text-sm font-extrabold transition disabled:opacity-50';
const plain = `${pill} bg-slate-100 text-slate-700 hover:bg-slate-200`;

/** The 3D picture on the page background, the details on a white card. */
const CourseSlide = ({
  course,
  position,
  actions,
}: {
  course: CourseSubmission;
  /** Place in the daily queue, for approved courses. */
  position?: number;
  actions: ReactNode;
}) => {
  const built = useMemo(
    () => buildCommunityCourse(course.design),
    [course.design]
  );
  return (
    <div className="flex h-full flex-col items-center gap-3">
      {built ? (
        <CourseSnapshot
          course={built}
          className="min-h-0 w-full max-w-xl flex-1"
        />
      ) : (
        <div className="flex-1" />
      )}
      <div className="w-full max-w-sm rounded-2xl bg-white p-4 shadow-lg shadow-sky-900/15">
        {/* Both shorten on long names, so the creator always shows. */}
        <h3 className="flex min-w-0 gap-1.5 text-base leading-tight font-extrabold text-slate-800">
          <span className="min-w-0 truncate">
            {position ? `${position}. ` : ''}
            {course.design.name}
          </span>
          <span className="max-w-[55%] shrink-0 truncate font-semibold text-slate-500">
            · u/{course.author}
          </span>
        </h3>
        <p className="mt-0.5 text-sm text-slate-600">
          Par {course.design.par} · creator took {course.creatorStrokes}{' '}
          {course.creatorStrokes === 1 ? 'stroke' : 'strokes'}
        </p>
        <div className="mt-3 flex gap-2">{actions}</div>
      </div>
    </div>
  );
};

/**
 * One course at a time: swipe, scroll, or use the arrows and dots. Built on
 * scroll snapping, so touch and trackpads work natively.
 */
const Carousel = <T extends { id: string }>({
  items,
  renderSlide,
}: {
  items: readonly T[];
  renderSlide: (item: T, index: number) => ReactNode;
}) => {
  const trackRef = useRef<HTMLDivElement>(null);
  const [index, setIndex] = useState(0);
  const current = Math.min(index, items.length - 1);

  const goTo = (target: number) => {
    const track = trackRef.current;
    if (!track) return;
    track.scrollTo({ left: target * track.clientWidth, behavior: 'smooth' });
  };

  const arrow =
    'absolute top-1/3 z-10 hidden h-10 w-10 cursor-pointer items-center justify-center rounded-full bg-white/90 text-xl font-black text-slate-700 shadow-lg hover:bg-white disabled:opacity-0 sm:flex';

  return (
    <div className="relative flex min-h-0 flex-1 flex-col gap-2">
      <div
        ref={trackRef}
        onScroll={(event) => {
          const track = event.currentTarget;
          setIndex(Math.round(track.scrollLeft / track.clientWidth));
        }}
        className="flex min-h-0 flex-1 snap-x snap-mandatory overflow-x-auto overflow-y-hidden [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
      >
        {items.map((item, i) => (
          <div
            key={item.id}
            className="h-full w-full shrink-0 snap-center px-1"
            aria-roledescription="slide"
            aria-label={`${i + 1} of ${items.length}`}
          >
            {renderSlide(item, i)}
          </div>
        ))}
      </div>
      {items.length > 1 ? (
        <>
          <button
            type="button"
            aria-label="Previous course"
            disabled={current === 0}
            onClick={() => goTo(current - 1)}
            className={`${arrow} left-0`}
          >
            ‹
          </button>
          <button
            type="button"
            aria-label="Next course"
            disabled={current === items.length - 1}
            onClick={() => goTo(current + 1)}
            className={`${arrow} right-0`}
          >
            ›
          </button>
          <div className="flex justify-center gap-1.5">
            {items.map((item, i) => (
              <button
                key={item.id}
                type="button"
                aria-label={`Course ${i + 1}`}
                aria-current={i === current}
                onClick={() => goTo(i)}
                className={`h-2 cursor-pointer rounded-full transition-all ${
                  i === current ? 'w-5 bg-white' : 'w-2 bg-white/50'
                }`}
              />
            ))}
          </div>
        </>
      ) : null}
    </div>
  );
};

type Tab = 'pending' | 'queue';

/** Moderators test, accept and reject courses offered as dailies. */
export const ReviewScreen = () => {
  const [state, setState] = useState<ReviewState>({ status: 'loading' });
  const [tab, setTab] = useState<Tab>('pending');
  const [playing, setPlaying] = useState<CourseSubmission | null>(null);
  /** Accept or Reject tapped on a card: confirm with remarks. */
  const [deciding, setDeciding] = useState<{
    course: CourseSubmission;
    verdict: ReviewVerdict;
  } | null>(null);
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

  const decide = async (id: string, action: ReviewAction, remarks = '') => {
    setBusy(true);
    try {
      const { notified } = await decideReview({ id, action, reason: remarks });
      showToast(
        action === 'remove' || notified
          ? DONE[action]
          : `${DONE[action]} The creator couldn't be messaged.`
      );
    } catch (error) {
      showToast(messageOf(error, 'Could not save that. Try again.'));
    }
    setDeciding(null);
    setPlaying(null);
    // Also after an error: another moderator may have decided already.
    await load();
    setBusy(false);
  };

  const playingCourse = playing && buildCommunityCourse(playing.design);
  // Still waiting for review (not already in the queue): decide in the game.
  const playingPending =
    playing !== null &&
    state.status === 'ready' &&
    state.pending.some((course) => course.id === playing.id);

  const tabButton = (value: Tab, label: string, count: number) => (
    <button
      type="button"
      onClick={() => setTab(value)}
      aria-pressed={tab === value}
      className={`cursor-pointer rounded-full px-4 py-1.5 text-sm font-extrabold transition ${
        tab === value
          ? 'bg-white text-sky-900 shadow'
          : 'text-white hover:bg-white/15'
      }`}
    >
      {label} ({count})
    </button>
  );

  const empty = (text: string) => (
    <p className="m-auto max-w-xs rounded-2xl bg-white/70 px-5 py-6 text-center text-sm font-medium text-sky-950/80">
      {text}
    </p>
  );

  return (
    <main className="relative h-full bg-[#2fa6d9]">
      <div className="mx-auto flex h-full max-w-4xl flex-col gap-3 p-4 pt-[max(1rem,env(safe-area-inset-top))] pb-[max(1rem,env(safe-area-inset-bottom))] sm:p-6">
        <header className="flex flex-col items-center gap-2 text-center">
          <h1 className="text-2xl font-black text-white drop-shadow-[0_2px_0_rgba(12,74,110,0.35)]">
            Review courses
          </h1>
          {state.status === 'ready' ? (
            <div className="flex gap-1 rounded-full bg-sky-900/20 p-1">
              {tabButton('pending', 'To review', state.pending.length)}
              {tabButton('queue', 'Daily queue', state.queue.length)}
            </div>
          ) : null}
        </header>

        {state.status === 'loading' ? (
          <p className="m-auto text-sm font-medium text-white">Loading…</p>
        ) : state.status === 'error' ? (
          <div className="m-auto flex flex-col items-center gap-3 rounded-2xl bg-white p-4">
            <p className="text-sm text-slate-700">{state.message}</p>
            <button
              type="button"
              onClick={() => void load()}
              className={`${plain} px-5`}
            >
              Try again
            </button>
          </div>
        ) : tab === 'pending' ? (
          state.pending.length === 0 ? (
            empty('Nothing to review right now.')
          ) : (
            <Carousel
              key="pending"
              items={state.pending}
              renderSlide={(course) => (
                <CourseSlide
                  course={course}
                  actions={
                    <>
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() =>
                          setDeciding({ course, verdict: 'approve' })
                        }
                        className={`${pill} bg-emerald-600 text-white hover:bg-emerald-500`}
                      >
                        Accept
                      </button>
                      <button
                        type="button"
                        onClick={() => setPlaying(course)}
                        className={plain}
                      >
                        ▶ Test
                      </button>
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() =>
                          setDeciding({ course, verdict: 'reject' })
                        }
                        className={`${pill} bg-red-50 text-red-700 hover:bg-red-100`}
                      >
                        Reject
                      </button>
                    </>
                  }
                />
              )}
            />
          )
        ) : state.queue.length === 0 ? (
          empty('No accepted courses. No daily is posted until you accept one.')
        ) : (
          <Carousel
            key="queue"
            items={state.queue}
            renderSlide={(course, i) => (
              <CourseSlide
                course={course}
                position={i + 1}
                actions={
                  <>
                    <button
                      type="button"
                      onClick={() => setPlaying(course)}
                      className={plain}
                    >
                      ▶ Test
                    </button>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => void decide(course.id, 'remove')}
                      className={`${pill} bg-red-50 text-red-700 hover:bg-red-100`}
                    >
                      Remove
                    </button>
                  </>
                }
              />
            )}
          />
        )}
      </div>

      {deciding ? (
        <div className="absolute inset-0 z-10 flex items-center justify-center bg-sky-950/40 p-4 backdrop-blur-[2px]">
          <div
            role="dialog"
            aria-labelledby="decide-title"
            className="animate-notice-in w-full max-w-sm rounded-3xl bg-white p-5 shadow-2xl sm:p-6"
          >
            <h2
              id="decide-title"
              className="mb-3 truncate text-xl font-black text-slate-800"
            >
              {deciding.verdict === 'approve' ? 'Accept' : 'Reject'}{' '}
              {deciding.course.design.name}?
            </h2>
            <ReviewDecisionForm
              author={deciding.course.author}
              busy={busy}
              verdicts={[deciding.verdict]}
              onDecide={(verdict, remarks) =>
                void decide(deciding.course.id, verdict, remarks)
              }
            />
            <button
              type="button"
              disabled={busy}
              onClick={() => setDeciding(null)}
              className="mt-2 w-full cursor-pointer rounded-full py-2 text-sm font-bold text-slate-500 hover:bg-slate-50"
            >
              Cancel
            </button>
          </div>
        </div>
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
            {...(playingPending
              ? {
                  decision: {
                    busy,
                    onDecide: (verdict: ReviewVerdict, remarks: string) =>
                      void decide(playing.id, verdict, remarks),
                  },
                }
              : {})}
          />
        </Suspense>
      ) : null}
    </main>
  );
};
