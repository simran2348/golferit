import { context, exitExpandedMode } from '@devvit/web/client';
import { useState } from 'react';
import { playablePost } from '../shared/daily';
import { GameScreen } from './screens/GameScreen';

/** Which course this post plays, from the post data the app set at creation. */
export const App = () => {
  const [playable] = useState(() => playablePost(context.postData));
  if (!playable) return <Unavailable />;
  return <GameScreen course={playable.course} post={playable.post} />;
};

/** Posts made with the removed built-in holes have nothing to play. */
const Unavailable = () => (
  <main className="flex h-full flex-col items-center justify-center gap-4 bg-[#2fa6d9] p-6 text-center">
    <p className="rounded-2xl bg-white/90 px-5 py-3 text-base font-extrabold text-slate-800 shadow-lg shadow-sky-900/20">
      This course is no longer available
    </p>
    <button
      type="button"
      onClick={(event) => {
        try {
          exitExpandedMode(event.nativeEvent);
        } catch {
          // Already inline: nothing to close.
        }
      }}
      className="cursor-pointer rounded-full bg-slate-800 px-5 py-2 text-sm font-bold text-white hover:bg-slate-700"
    >
      Back to the post
    </button>
  </main>
);
