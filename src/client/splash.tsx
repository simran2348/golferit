import './index.css';

import { context, requestExpandedMode } from '@devvit/web/client';
import { StrictMode, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { formatDuration } from '../shared/scoring';
import { courseForPost, parsePostData, postLabel } from '../shared/daily';
import { usePlayer, type PlayerState } from './hooks/usePlayer';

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

/**
 * Inline feed view. Deliberately light: no Three.js here. Post data is read
 * synchronously; best/streak arrive from one small request.
 */
export const Splash = () => {
  const [post] = useState(() => parsePostData(context.postData));
  const course = courseForPost(post);
  const player = usePlayer();

  return (
    <main className="relative flex h-full flex-col items-center justify-center gap-4 roomy:gap-5 overflow-hidden bg-gradient-to-b from-sky-300 via-sky-400 to-sky-500 px-6 text-center select-none">
      <div
        aria-hidden="true"
        className="absolute -bottom-24 left-1/2 h-48 roomy:h-56 w-[140%] -translate-x-1/2 rounded-[50%] bg-emerald-400"
      />
      <div className="relative flex flex-col items-center gap-1">
        <p className="text-xs roomy:text-sm font-bold tracking-[0.3em] text-white/90 uppercase">
          {post.kind === 'daily'
            ? 'Daily Challenge'
            : post.kind === 'community'
              ? 'Community Course'
              : '3D Mini Golf'}
        </p>
        <h1 className="text-5xl roomy:text-7xl font-black tracking-tight text-white drop-shadow-[0_4px_0_rgba(12,74,110,0.35)]">
          Golferit
        </h1>
      </div>
      <div className="relative rounded-2xl bg-white/90 px-4 py-2 roomy:px-6 roomy:py-3 shadow-lg shadow-sky-900/20">
        <p className="text-[11px] roomy:text-xs font-bold tracking-widest text-emerald-600 uppercase">
          {postLabel(post)}
        </p>
        <p className="text-base roomy:text-xl font-extrabold text-slate-800">
          {course.name} · Par {course.par}
        </p>
      </div>
      <button
        type="button"
        className="relative cursor-pointer rounded-full bg-orange-500 px-8 py-3 text-lg roomy:px-12 roomy:py-4 roomy:text-2xl font-extrabold text-white shadow-[0_5px_0_#c2410c] transition hover:bg-orange-400 active:translate-y-1 active:shadow-[0_1px_0_#c2410c]"
        onClick={(e) => requestExpandedMode(e.nativeEvent, 'game')}
      >
        Play
      </button>
      <PlayerLine player={player} />
      <button
        type="button"
        className="relative cursor-pointer rounded-full bg-white/85 px-4 py-1.5 text-sm font-bold text-sky-900 shadow transition hover:bg-white"
        onClick={(e) => requestExpandedMode(e.nativeEvent, 'editor')}
      >
        🛠 Build your own course
      </button>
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
