import './index.css';

import { context, requestExpandedMode } from '@devvit/web/client';
import { StrictMode, useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { formatDuration } from '../shared/scoring';
import {
  communityCourseOf,
  courseForPost,
  parsePostData,
  postLabel,
} from '../shared/daily';
import type { LeaderboardResponse } from '../shared/api';
import { LeaderboardPanel } from './components/LeaderboardPanel';
import { usePlayer, type PlayerState } from './hooks/usePlayer';
import { fetchLeaderboard, fetchReviewStatus } from './services/api';

/** The name, with a golf ball for the dot of the "i". */
const Logo = () => (
  <h1
    aria-label="Golferit"
    className="text-5xl roomy:text-7xl font-black tracking-tight text-white drop-shadow-[0_4px_0_rgba(12,74,110,0.35)]"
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

/** One line under the Play button: personal best / streak / nudge. */
const PlayerLine = ({ player }: { player: PlayerState }) => {
  if (player.status !== 'ready' || !player.username) return null;
  const { best, streak } = player;
  const parts: string[] = [];
  if (best) {
    parts.push(
      `Your best: ${best.strokes} · ${formatDuration(best.timeMs)} (#${best.rank})`
    );
  }
  if (streak && streak.current > 0) {
    parts.push(`🔥 ${streak.current}-day streak`);
  }
  return (
    <p className="relative text-sm font-semibold text-emerald-950/80">
      {parts.length > 0
        ? parts.join('  ·  ')
        : `Ready when you are, u/${player.username}`}
    </p>
  );
};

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
      className="rounded-full bg-sky-950/80 px-4 py-1.5 text-sm font-bold text-white shadow transition hover:bg-sky-950"
      onClick={(e) => requestExpandedMode(e.nativeEvent, 'review')}
    >
      Review courses{pending > 0 ? ` (${pending})` : ''}
    </button>
  );
};

/**
 * Inline feed view. Deliberately light: no Three.js here. Post data is read
 * synchronously; best/streak arrive from one small request.
 */
export const Splash = () => {
  const [post] = useState(() => parsePostData(context.postData));
  const course = courseForPost(post);
  const author = communityCourseOf(post)?.author;
  const player = usePlayer();
  const [boardOpen, setBoardOpen] = useState(false);
  const [leaderboard, setLeaderboard] = useState<LeaderboardResponse | null>(
    null
  );
  const [leaderboardError, setLeaderboardError] = useState(false);

  const loadLeaderboard = () => {
    setLeaderboardError(false);
    fetchLeaderboard().then(setLeaderboard, () => setLeaderboardError(true));
  };

  return (
    <main className="relative flex h-full flex-col items-center justify-center gap-4 short:gap-2.5 roomy:gap-5 overflow-hidden bg-gradient-to-b from-sky-300 via-sky-400 to-sky-500 px-6 text-center select-none">
      <div
        aria-hidden="true"
        className="absolute -bottom-24 left-1/2 h-48 roomy:h-56 w-[140%] -translate-x-1/2 rounded-[50%] bg-emerald-400"
      />
      <div className="relative flex flex-col items-center gap-1">
        {post.kind === 'practice' ? null : (
          <p className="text-xs roomy:text-sm font-bold tracking-[0.3em] short:hidden text-white/90 uppercase">
            {post.kind === 'daily' ? 'Daily Challenge' : 'Community Course'}
          </p>
        )}
        <Logo />
      </div>
      <div className="relative rounded-2xl bg-white/90 px-4 py-2 roomy:px-6 roomy:py-3 shadow-lg shadow-sky-900/20">
        <p className="text-[11px] roomy:text-xs font-bold tracking-widest text-emerald-600 uppercase">
          {postLabel(post)}
        </p>
        <p className="text-base roomy:text-xl font-extrabold text-slate-800">
          {course.name} · Par {course.par}
        </p>
        {post.kind === 'daily' && author ? (
          <p className="text-xs font-semibold text-slate-500">by u/{author}</p>
        ) : null}
      </div>
      <div className="relative flex items-center gap-3">
        <button
          type="button"
          className="relative cursor-pointer rounded-full bg-orange-500 px-8 py-3 text-lg roomy:px-12 roomy:py-4 roomy:text-2xl font-extrabold text-white shadow-[0_5px_0_#c2410c] transition hover:bg-orange-400 active:translate-y-1 active:shadow-[0_1px_0_#c2410c]"
          onClick={(e) => requestExpandedMode(e.nativeEvent, 'game')}
        >
          Play
        </button>
        <button
          type="button"
          aria-label="Open leaderboard"
          title="Leaderboard"
          className="flex h-12 w-12 roomy:h-16 roomy:w-16 cursor-pointer items-center justify-center rounded-full bg-amber-400 text-xl roomy:text-3xl shadow-[0_5px_0_#b45309] transition hover:bg-amber-300 active:translate-y-1 active:shadow-[0_1px_0_#b45309]"
          onClick={() => {
            setBoardOpen(true);
            loadLeaderboard();
          }}
        >
          <span aria-hidden="true">🏆</span>
        </button>
      </div>
      <PlayerLine player={player} />
      <div className="relative flex flex-wrap items-center justify-center gap-2">
        <button
          type="button"
          className="relative cursor-pointer rounded-full bg-white/85 px-4 py-1.5 text-sm font-bold text-sky-900 shadow transition hover:bg-white"
          onClick={(e) => requestExpandedMode(e.nativeEvent, 'editor')}
        >
          🛠 Build your own course
        </button>
        {player.status === 'ready' && player.username ? <ReviewButton /> : null}
      </div>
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
