import { lazy, Suspense, useMemo, useState } from 'react';
import type { CourseDefinition } from '../../shared/types/course';
import type { GolferitPostData } from '../../shared/daily';
import { GameCanvas } from '../components/GameCanvas';
import { Hud } from '../components/Hud';
import { LeaderboardPanel } from '../components/LeaderboardPanel';
import { ResultCard } from '../components/ResultCard';
import { ZoomControls } from '../components/ZoomControls';
import { ZoomController } from '../game/engine/ZoomController';
import { GameSession } from '../game/logic/GameSession';
import { useGameSnapshot } from '../hooks/useGameSnapshot';
import { usePlayer } from '../hooks/usePlayer';
import { useScoreboard } from '../hooks/useScoreboard';
import { ScoreboardStore } from '../services/ScoreboardStore';

// Shares the Three.js chunk the game already loaded.
const CoursePreview = lazy(() =>
  import('../editor/CoursePreview').then((m) => ({ default: m.CoursePreview }))
);

type GameScreenProps = {
  course: CourseDefinition;
  post: GolferitPostData;
};

export const GameScreen = ({ course, post }: GameScreenProps) => {
  const player = usePlayer();
  const session = useMemo(() => new GameSession(course), [course]);
  const scoreboardStore = useMemo(
    () => new ScoreboardStore(session),
    [session]
  );
  const snapshot = useGameSnapshot(session);
  const scoreboard = useScoreboard(scoreboardStore);
  const [zoom] = useState(() => new ZoomController());
  const [leaderboardOpen, setLeaderboardOpen] = useState(false);
  const [previewOpen, setPreviewOpen] = useState(false);

  const openLeaderboard = () => {
    setLeaderboardOpen(true);
    void scoreboardStore.refreshLeaderboard();
  };

  return (
    <main className="relative h-full w-full overflow-hidden bg-[#2fa6d9] select-none">
      <GameCanvas course={course} session={session} zoom={zoom} />
      <Hud
        course={course}
        post={post}
        player={player}
        snapshot={snapshot}
        scoreboard={scoreboard}
        onOpenLeaderboard={openLeaderboard}
        onOpenPreview={() => setPreviewOpen(true)}
      />
      <ZoomControls zoom={zoom} />
      {snapshot.result && !leaderboardOpen ? (
        <ResultCard
          result={snapshot.result}
          course={course}
          post={post}
          scoreboard={scoreboard}
          onPlayAgain={session.restart}
        />
      ) : null}
      {leaderboardOpen ? (
        <LeaderboardPanel
          scoreboard={scoreboard}
          onClose={() => setLeaderboardOpen(false)}
          onRetry={() => void scoreboardStore.refreshLeaderboard()}
        />
      ) : null}
      {previewOpen ? (
        <Suspense fallback={null}>
          <CoursePreview
            course={course}
            backLabel="Back"
            showTitle={false}
            onBack={() => setPreviewOpen(false)}
          />
        </Suspense>
      ) : null}
    </main>
  );
};
