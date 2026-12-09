import type { LeaderboardResponse, ScoreEntry } from '../../shared/api';
import { formatDuration } from '../../shared/scoring';

type LeaderboardListProps = {
  leaderboard: LeaderboardResponse;
  /** Leave out the viewer's own row when they aren't in the top 10. */
  topOnly?: boolean;
};

/*
 * Sized so the header, the top 10 and the viewer's row always fit without
 * scrolling: 28px rows normally, 18px rows on short screens (`compact`).
 */
const Row = ({ entry, isMe }: { entry: ScoreEntry; isMe: boolean }) => (
  <li
    className={`flex items-center gap-3 rounded-lg px-3 py-1 text-sm leading-5 compact:py-px compact:text-xs compact:leading-4 ${
      isMe ? 'bg-emerald-100 font-bold text-emerald-900' : 'text-slate-700'
    }`}
  >
    <span className="w-6 text-right font-black text-slate-400 tabular-nums">
      {entry.rank}
    </span>
    <span className="min-w-0 flex-1 truncate text-left">
      u/{entry.username}
    </span>
    <span className="font-semibold tabular-nums">{entry.strokes}</span>
    <span className="w-14 text-right text-slate-500 tabular-nums">
      {formatDuration(entry.timeMs)}
    </span>
  </li>
);

/** The top 10 by strokes, then time, plus the viewer's row if off the list. */
export const LeaderboardList = ({
  leaderboard,
  topOnly = false,
}: LeaderboardListProps) => {
  const { entries, me } = leaderboard;
  const meShown = me !== null && entries.some((e) => e.rank === me.rank);

  if (entries.length === 0) {
    return (
      <p className="py-4 text-center text-sm text-slate-500">
        No scores yet. Be the first to sink it!
      </p>
    );
  }

  return (
    <ol className="flex flex-col gap-0.5 compact:gap-0">
      <li className="flex gap-3 px-3 text-[10px] leading-4 font-bold tracking-widest text-slate-400 uppercase compact:leading-3">
        <span className="w-6 text-right">#</span>
        <span className="flex-1 text-left">Player</span>
        <span>Strokes</span>
        <span className="w-14 text-right">Time</span>
      </li>
      {entries.map((entry) => (
        <Row key={entry.rank} entry={entry} isMe={me?.rank === entry.rank} />
      ))}
      {me && !meShown && !topOnly ? (
        <>
          {/* Your rank, below the top 10, after a dashed rule. */}
          <li
            aria-hidden="true"
            className="mx-3 my-1 border-t border-dashed border-slate-300 compact:my-0.5"
          />
          <Row entry={me} isMe />
        </>
      ) : null}
    </ol>
  );
};
