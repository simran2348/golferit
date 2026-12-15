import './index.css';

import { context, requestExpandedMode, showToast } from '@devvit/web/client';
import { StrictMode, useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { playablePost, postLabel } from '../shared/daily';
import type { LeaderboardResponse } from '../shared/api';
import { CourseSnapshot } from './components/CourseSnapshot';
import { loadSnapshot } from './game/engine/loadSnapshot';
import { LeaderboardPanel } from './components/LeaderboardPanel';
import { usePlayer } from './hooks/usePlayer';
import {
  ApiError,
  fetchLeaderboard,
  fetchReviewStatus,
  joinSubreddit,
} from './services/api';

/** The name, with a golf ball for the dot of the "i". */

// The course picture needs Three.js: start fetching it before React renders.
loadSnapshot().catch(() => {
  // CourseSnapshot retries and leaves the space empty if it still fails.
});

const Logo = () => (
  <h1
    aria-label="Golferit"
    className="text-5xl roomy:text-6xl font-black tracking-tight text-white drop-shadow-[0_4px_0_rgba(12,74,110,0.35)]"
  >
    <span aria-hidden="true">
      Golfer
      {/* Stacked on one baseline, so the ball sits right in any font. */}
      <span className="inline-grid items-baseline justify-items-center *:col-start-1 *:row-start-1">
        <span>ı</span>
        <svg
          viewBox="0 0 20 20"
          className="h-[0.27em] w-[0.27em] -translate-y-[0.62em]"
        >
          <circle cx="10" cy="10" r="10" fill="#cbd5e1" />
          <circle cx="9.1" cy="9.1" r="8.7" fill="#fff" />
          <g fill="#94a3b8">
            <circle cx="6.5" cy="6" r="1.3" />
            <circle cx="11.5" cy="5" r="1.3" />
            <circle cx="4.8" cy="11" r="1.3" />
            <circle cx="9.5" cy="10" r="1.3" />
            <circle cx="14.5" cy="9" r="1.3" />
            <circle cx="8" cy="15" r="1.3" />
            <circle cx="13" cy="14" r="1.3" />
          </g>
        </svg>
      </span>
      t
    </span>
  </h1>
);

/** Moderators only: opens the daily-challenge submissions. */
const ReviewButton = () => {
  const [pending, setPending] = useState<number | null>(null);
  useEffect(() => {
    fetchReviewStatus().then(
      (status) => setPending(status.moderator ? status.pending : null),
      () => setPending(null)
    );
  }, []);
  if (pending === null) return null;
  return (
    <button
      type="button"
      className="cursor-pointer rounded-full bg-sky-950/80 px-3.5 py-2 text-sm font-bold text-white shadow-[0_4px_0_rgba(8,47,73,0.9)] transition hover:bg-sky-950 active:translate-y-0.5 active:shadow-none"
      onClick={(e) => requestExpandedMode(e.nativeEvent, 'review')}
    >
      Review courses{pending > 0 ? ` (${pending})` : ''}
    </button>
  );
};

/**
 * Players who aren't members yet: a shiny green Join. Subscribes them as
 * themselves, only on this tap.
 */
const JoinButton = ({ onJoined }: { onJoined: () => void }) => {
  const [busy, setBusy] = useState(false);
  const join = async () => {
    setBusy(true);
    try {
      await joinSubreddit();
      showToast({
        text: `Welcome to r/${context.subredditName}!`,
        appearance: 'success',
      });
      onJoined();
    } catch (error) {
      showToast(
        error instanceof ApiError && error.code === 'unauthenticated'
          ? 'Log in to join'
          : 'Could not join right now. Try again.'
      );
      setBusy(false);
    }
  };
  return (
    <button
      type="button"
      disabled={busy}
      className="shine cursor-pointer rounded-full bg-gradient-to-b from-emerald-300 via-emerald-500 to-emerald-600 px-5 py-2 text-base font-extrabold text-white shadow-[inset_0_1px_0_rgb(255_255_255/0.6),0_4px_0_#047857] [text-shadow:0_1px_0_rgb(4_120_87/0.6)] transition hover:brightness-110 active:translate-y-0.5 active:shadow-[inset_0_1px_0_rgb(255_255_255/0.6),0_1px_0_#047857] disabled:cursor-default disabled:opacity-80"
      onClick={() => void join()}
    >
      {busy ? 'Joining…' : `Join r/${context.subredditName}`}
    </button>
  );
};

/**
 * Inline feed view. Kept light: Three.js loads only after the page is up, for
 * one frame. Top to bottom: title, hole, a still 3D picture of the course,
 * then Play (and Join for players who aren't members yet). Scores open from
 * the 🏆 at the top right; the editor sits behind the 🛠 just below it.
 */
export const Splash = () => {
  // Null on posts made with the removed built-in holes.
  const [playable] = useState(() => playablePost(context.postData));
  const player = usePlayer();
  const [boardOpen, setBoardOpen] = useState(false);
  const [leaderboard, setLeaderboard] = useState<LeaderboardResponse | null>(
    null
  );
  const [leaderboardError, setLeaderboardError] = useState(false);
  const [joined, setJoined] = useState(false);

  const loadLeaderboard = () => {
    fetchLeaderboard().then(
      (board) => {
        setLeaderboard(board);
        setLeaderboardError(false);
      },
      () => setLeaderboardError(true)
    );
  };

  return (
    <main className="relative flex h-full flex-col items-center gap-2 overflow-hidden bg-[#2fa6d9] px-4 pt-4 pb-4 text-center select-none short:gap-1.5 short:pt-2 short:pb-2 roomy:gap-3 roomy:pt-5">
      <button
        type="button"
        aria-label="Open leaderboard"
        title="Leaderboard"
        className="absolute top-3 right-3 flex h-9 w-9 cursor-pointer items-center justify-center rounded-full bg-amber-400 text-base shadow-[0_3px_0_#b45309] transition hover:bg-amber-300 active:translate-y-0.5 active:shadow-[0_1px_0_#b45309]"
        onClick={() => {
          setBoardOpen(true);
          loadLeaderboard();
        }}
      >
        <span aria-hidden="true">🏆</span>
      </button>
      <Logo />
      <div className="relative rounded-xl bg-white/90 px-3 py-1 shadow-lg shadow-sky-900/20 roomy:rounded-2xl roomy:px-4 roomy:py-1.5">
        {playable ? (
          <>
            <p className="text-[9px] font-bold tracking-widest text-emerald-600 uppercase roomy:text-[10px]">
              {postLabel(playable.post)}
            </p>
            <p className="text-sm font-extrabold text-slate-800 roomy:text-base">
              {playable.course.name} · Par {playable.course.par}
            </p>
          </>
        ) : (
          <p className="text-sm font-extrabold text-slate-800 roomy:text-base">
            This course is no longer available
          </p>
        )}
      </div>
      {playable ? (
        <CourseSnapshot
          course={playable.course}
          className="min-h-0 w-full max-w-4xl flex-1"
        />
      ) : (
        <div className="flex-1" />
      )}
      <div className="relative flex flex-wrap items-center justify-center gap-2">
        {playable ? (
          <button
            type="button"
            className="cursor-pointer rounded-full bg-orange-500 px-6 py-2 text-base font-extrabold text-white shadow-[0_4px_0_#c2410c] transition hover:bg-orange-400 active:translate-y-0.5 active:shadow-[0_1px_0_#c2410c]"
            onClick={(e) => requestExpandedMode(e.nativeEvent, 'game')}
          >
            Play
          </button>
        ) : null}
        {player.status === 'ready' && player.canJoin && !joined ? (
          <JoinButton onJoined={() => setJoined(true)} />
        ) : null}
        {player.status === 'ready' && player.username ? <ReviewButton /> : null}
      </div>
      <button
        type="button"
        aria-label="Build your own course"
        title="Build your own course"
        className="absolute top-16 right-3 flex h-9 w-9 cursor-pointer items-center justify-center rounded-full bg-white/85 text-base shadow transition hover:bg-white"
        onClick={(e) => requestExpandedMode(e.nativeEvent, 'editor')}
      >
        <span aria-hidden="true">🛠</span>
      </button>
      {boardOpen ? (
        <LeaderboardPanel
          scoreboard={{ leaderboard, leaderboardError }}
          onClose={() => setBoardOpen(false)}
          onRetry={loadLeaderboard}
        />
      ) : null}
    </main>
  );
};

const root = document.getElementById('root');
if (!root) throw new Error('Missing #root element');

createRoot(root).render(
  <StrictMode>
    <Splash />
  </StrictMode>
);
