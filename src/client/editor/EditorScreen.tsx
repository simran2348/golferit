import { navigateTo, showToast } from '@devvit/web/client';
import {
  lazy,
  Suspense,
  useCallback,
  useMemo,
  useState,
  type ReactNode,
} from 'react';
import {
  MAX_PAR,
  MIN_PAR,
  PLACEHOLDER_NAME,
  nextPortalSlot,
  type CourseDesign,
  type PortalEnd,
} from '../../shared/editor/design';
import {
  buildCourseFromDesign,
  courseNameError,
} from '../../shared/editor/buildCourse';
import type { CourseDefinition } from '../../shared/types/course';
import { DesignGrid } from './DesignGrid';
import { ItemGlyph } from './ItemGlyph';
import { PublishDialog, type PublishKind } from './PublishDialog';
import {
  EDIT_TOOLS,
  OBSTACLE_TOOLS,
  TOOLS,
  portalHint,
  type Tool,
  type ToolInfo,
} from './tools';
import { useEditorDraft, type SaveStatus } from './useEditorDraft';
import { ApiError, publishCourse, submitDailyCourse } from '../services/api';
import type { VerifiedRun } from './TestPlay';

// The 3D engine and physics load only when you press Test play.
const TestPlay = lazy(() =>
  import('./TestPlay').then((m) => ({ default: m.TestPlay }))
);

// Full-screen 3D view; shares the Three.js chunk with TestPlay.
const CoursePreview = lazy(() =>
  import('./CoursePreview').then((m) => ({ default: m.CoursePreview }))
);

const SAVE_LABEL: Record<SaveStatus, string> = {
  loading: 'Loading draft…',
  idle: 'New course',
  saving: 'Saving…',
  saved: 'Saved ✓',
  unauthenticated: 'Log in to save',
  error: 'Not saved',
};

const designKey = (design: CourseDesign) =>
  JSON.stringify({ t: design.tiles, i: design.items, p: design.par });

type PortalSlot = { pair: number; end: PortalEnd };

const ToolIcon = ({ tool, portal }: { tool: Tool; portal: PortalSlot }) => {
  if (tool === 'track' || tool === 'water' || tool === 'erase') {
    return (
      <span
        aria-hidden="true"
        className={`block h-6 w-6 rounded-md desktop:h-8 desktop:w-8 border-2 ${
          tool === 'track'
            ? 'border-emerald-700/30 bg-[#74d35a]'
            : tool === 'water'
              ? 'border-sky-700/30 bg-[#3cb7f0]'
              : 'border-dashed border-slate-400 bg-white'
        }`}
      />
    );
  }
  return (
    <svg
      viewBox="0 0 10 10"
      className="h-6 w-6 desktop:h-8 desktop:w-8"
      aria-hidden="true"
    >
      <ItemGlyph
        kind={tool}
        rotation={0}
        x={0}
        y={0}
        pair={portal.pair}
        end={portal.end}
      />
    </svg>
  );
};

type ToolRailProps = {
  label: string;
  tools: readonly ToolInfo[];
  active: Tool;
  /** The teleporter the tool places next (its icon shows it). */
  portal: PortalSlot;
  onSelect: (tool: Tool) => void;
  footer?: ReactNode;
};

/**
 * Tool column (two across on wide screens). The tools scroll if they don't
 * fit; `footer` stays put below them.
 */
const ToolRail = ({
  label,
  tools,
  active,
  portal,
  onSelect,
  footer,
}: ToolRailProps) => (
  <nav
    aria-label={label}
    className="flex w-[3.75rem] shrink-0 flex-col overflow-hidden rounded-2xl bg-white/90 shadow-lg sm:w-[8.5rem] desktop:w-[10.5rem]"
  >
    <div className="thin-scrollbar flex min-h-0 flex-1 flex-col gap-1 overflow-y-auto p-1 sm:grid sm:auto-rows-min sm:grid-cols-2 sm:p-1.5 desktop:gap-1.5 desktop:p-2">
      <p className="pt-0.5 text-center text-[8px] font-bold tracking-normal text-slate-400 uppercase sm:col-span-2 sm:text-[10px] sm:tracking-wider desktop:text-xs">
        {label}
      </p>
      {tools.map((t) => (
        <button
          key={t.id}
          type="button"
          onClick={() => onSelect(t.id)}
          aria-pressed={active === t.id}
          className={`flex flex-col items-center gap-0.5 rounded-xl px-0.5 py-1.5 text-[10px] font-bold transition sm:text-[11px] desktop:gap-1 desktop:py-2.5 desktop:text-xs ${
            active === t.id
              ? 'bg-orange-500 text-white shadow'
              : 'text-slate-600 hover:bg-slate-100'
          }`}
        >
          <ToolIcon tool={t.id} portal={portal} />
          {t.label}
        </button>
      ))}
    </div>
    {footer ? (
      <div className="shrink-0 border-t border-slate-200 p-1 sm:p-1.5 desktop:p-2">
        {footer}
      </div>
    ) : null}
  </nav>
);

export const EditorScreen = () => {
  const draft = useEditorDraft();
  const { design } = draft;
  const [tool, setTool] = useState<Tool>('track');
  const [testCourse, setTestCourse] = useState<CourseDefinition | null>(null);
  /** Best winning test run, tied to the exact layout it was played on. */
  const [verifiedRun, setVerifiedRun] = useState<
    (VerifiedRun & { key: string }) | null
  >(null);
  const [loginNoticeDismissed, setLoginNoticeDismissed] = useState(false);
  const [publishStep, setPublishStep] = useState<
    'closed' | 'choose' | 'publishing' | 'submitted'
  >('closed');
  const [publishAs, setPublishAs] = useState<PublishKind>('community');
  const [previewCourse, setPreviewCourse] = useState<CourseDefinition | null>(
    null
  );

  // The name is asked for when publishing, so it never blocks testing.
  const build = useMemo(
    () =>
      buildCourseFromDesign(
        courseNameError(design.name)
          ? { ...design, name: PLACEHOLDER_NAME }
          : design,
        'draft'
      ),
    [design]
  );
  const testedKey = useMemo(() => designKey(design), [design]);
  const verified = verifiedRun?.key === testedKey ? verifiedRun : null;
  const toolInfo = TOOLS.find((t) => t.id === tool);
  // All six placed: the icon keeps showing the last (yellow) pair.
  const portalSlot: PortalSlot = nextPortalSlot(design) ?? {
    pair: 2,
    end: 'out',
  };
  const hint = tool === 'portal' ? portalHint(design) : toolInfo?.hint;

  const paint = useCallback(
    (col: number, row: number, strokeStart: boolean) =>
      draft.paint(tool, col, row, strokeStart),
    [draft, tool]
  );

  const startTest = () => {
    if (build.ok) setTestCourse(build.course);
  };
  const handleVerified = useCallback(
    (run: VerifiedRun) =>
      setVerifiedRun((previous) =>
        previous?.key === testedKey && previous.strokes <= run.strokes
          ? previous
          : { ...run, key: testedKey }
      ),
    [testedKey]
  );

  const publish = async () => {
    if (!verified) return;
    setPublishStep('publishing');
    try {
      const body = {
        design,
        shots: verified.shots,
        penalties: verified.penalties,
      };
      if (publishAs === 'daily') {
        await submitDailyCourse(body);
        draft.markDailyPending();
        setPublishStep('submitted');
        return;
      }
      const { url } = await publishCourse(body);
      showToast({ text: 'Your course is live!', appearance: 'success' });
      navigateTo(url);
    } catch (error) {
      setPublishStep('closed');
      showToast(
        error instanceof ApiError && error.code !== 'network'
          ? error.message
          : 'Could not publish. Try again.'
      );
    }
  };

  return (
    <main className="relative h-full bg-gradient-to-b from-sky-300 to-sky-500 select-none">
      {/* Centred on wide screens, so the tools stay next to the grid. */}
      <div className="mx-auto flex h-full max-w-[max(48rem,calc(100dvh+14rem))] flex-col">
        {/* Header */}
        <header className="flex items-center gap-2 p-3 pt-[max(0.75rem,env(safe-area-inset-top))]">
          <div className="flex items-center rounded-xl bg-white/95 shadow">
            <button
              type="button"
              aria-label="Lower par"
              disabled={design.par <= MIN_PAR}
              onClick={() => draft.setPar(design.par - 1)}
              className="h-10 w-8 font-black text-slate-700 disabled:text-slate-300"
            >
              −
            </button>
            <span className="w-12 text-center text-sm font-bold whitespace-nowrap text-slate-700">
              Par {design.par}
            </span>
            <button
              type="button"
              aria-label="Raise par"
              disabled={design.par >= MAX_PAR}
              onClick={() => draft.setPar(design.par + 1)}
              className="h-10 w-8 font-black text-slate-700 disabled:text-slate-300"
            >
              +
            </button>
          </div>
          <button
            type="button"
            disabled={!build.ok}
            onClick={() => {
              if (build.ok) setPreviewCourse(build.course);
            }}
            aria-label="View course in 3D"
            title={build.ok ? 'View in 3D' : 'Fix the course to view it in 3D'}
            className="ml-auto h-10 rounded-xl bg-sky-900 px-3 text-sm font-black text-white shadow transition hover:bg-sky-800 disabled:bg-white/70 disabled:text-slate-400"
          >
            3D
          </button>
        </header>

        {draft.loggedOut && !loginNoticeDismissed ? (
          <div
            role="status"
            className="mx-2 mb-2 flex items-start gap-2 rounded-xl bg-amber-100 px-3 py-2 text-xs font-semibold text-amber-900 shadow"
          >
            <p className="min-w-0 flex-1">
              You're not logged in, so this course won't be saved or published.
              Log in to Reddit first if you want to keep it.
            </p>
            <button
              type="button"
              onClick={() => setLoginNoticeDismissed(true)}
              aria-label="Dismiss"
              className="-my-0.5 shrink-0 px-1 text-base leading-none font-black text-amber-700 hover:text-amber-950"
            >
              ×
            </button>
          </div>
        ) : null}

        {/* Edit rail · grid · obstacle rail */}
        <div className="flex min-h-0 flex-1 gap-2 px-2">
          <ToolRail
            portal={portalSlot}
            label="Edit"
            tools={EDIT_TOOLS}
            active={tool}
            onSelect={setTool}
            footer={
              <button
                type="button"
                onClick={draft.undo}
                disabled={!draft.canUndo}
                className="flex w-full flex-col items-center justify-center rounded-xl py-1 text-[10px] font-bold text-slate-700 transition enabled:hover:bg-slate-100 disabled:text-slate-300 sm:flex-row sm:gap-1.5 sm:py-2 sm:text-xs desktop:text-sm"
              >
                <span aria-hidden="true" className="text-lg leading-none">
                  ↶
                </span>
                Undo
              </button>
            }
          />
          <div className="min-h-0 min-w-0 flex-1">
            <DesignGrid
              design={design}
              onStrokeStart={draft.strokeStart}
              onPaint={paint}
            />
          </div>
          <ToolRail
            portal={portalSlot}
            label="Obstacles"
            tools={OBSTACLE_TOOLS}
            active={tool}
            onSelect={setTool}
          />
        </div>
        <p className="px-3 pt-1.5 text-center text-xs font-medium text-sky-950/80">
          <span className="font-bold">{toolInfo?.label}:</span> {hint}
        </p>

        {/* Status + test */}
        <footer className="flex items-center gap-2 p-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]">
          <div className="min-w-0 flex-1 rounded-xl bg-white/90 px-3 py-2 text-xs shadow">
            <div className="flex items-start justify-between gap-2 font-bold text-slate-500">
              <p className="min-w-0">
                {SAVE_LABEL[draft.saveStatus]}
                {draft.canResume ? (
                  <button
                    type="button"
                    onClick={draft.resumeDraft}
                    className="ml-2 font-bold text-sky-700 underline underline-offset-2 hover:text-sky-900"
                  >
                    Resume last draft
                  </button>
                ) : null}
                {verified ? (
                  <span className="ml-2 text-emerald-600">· Verified ✓</span>
                ) : null}
              </p>
              {draft.canReset ? (
                <button
                  type="button"
                  onClick={() => {
                    draft.reset();
                    showToast('Started over. Tap ↶ to undo.');
                  }}
                  className="shrink-0 font-bold text-red-600 underline underline-offset-2 hover:text-red-700"
                >
                  Start over
                </button>
              ) : null}
            </div>
            <p
              className={`truncate font-semibold ${build.ok ? 'text-emerald-700' : 'text-red-600'}`}
            >
              {build.ok
                ? verified
                  ? draft.loggedOut
                    ? `You sank it in ${verified.strokes}. Log in to publish.`
                    : `You sank it in ${verified.strokes}. Ready to publish!`
                  : 'Looks playable! Test it to verify.'
                : `${build.errors[0] ?? ''}${build.errors.length > 1 ? ` (+${build.errors.length - 1} more)` : ''}`}
            </p>
          </div>
          {verified ? (
            <>
              <button
                type="button"
                onClick={startTest}
                aria-label="Test again"
                className="h-12 w-12 shrink-0 rounded-full bg-white/95 text-lg font-black text-orange-600 shadow hover:bg-white"
              >
                ▶
              </button>
              <button
                type="button"
                disabled={draft.loggedOut}
                onClick={() => setPublishStep('choose')}
                className="shrink-0 rounded-full bg-emerald-600 px-5 py-3 font-extrabold text-white shadow-[0_4px_0_#047857] transition hover:bg-emerald-500 active:translate-y-1 active:shadow-[0_1px_0_#047857] disabled:bg-slate-400 disabled:text-sm disabled:shadow-none"
              >
                {draft.loggedOut ? 'Log in to publish' : 'Publish'}
              </button>
            </>
          ) : (
            <button
              type="button"
              disabled={!build.ok}
              onClick={startTest}
              className="shrink-0 rounded-full bg-orange-500 px-5 py-3 font-extrabold text-white shadow-[0_4px_0_#c2410c] transition hover:bg-orange-400 active:translate-y-1 active:shadow-[0_1px_0_#c2410c] disabled:bg-slate-400 disabled:shadow-none"
            >
              ▶ Test
            </button>
          )}
        </footer>
      </div>

      {publishStep !== 'closed' && verified ? (
        <PublishDialog
          name={design.name}
          onNameChange={draft.setName}
          kind={publishAs}
          onKindChange={setPublishAs}
          step={publishStep}
          dailyPending={draft.dailyPending}
          onConfirm={() => void publish()}
          onClose={() => {
            setPublishStep('closed');
            setPublishAs('community');
          }}
        />
      ) : null}

      {/* Full-screen 3D: covers the editor, which stays mounted underneath. */}
      {previewCourse ? (
        <Suspense
          fallback={
            <div className="absolute inset-0 z-20 flex items-center justify-center bg-[#2fa6d9] font-bold text-white">
              Loading 3D…
            </div>
          }
        >
          <CoursePreview
            course={previewCourse}
            onBack={() => setPreviewCourse(null)}
            onTest={() => {
              setPreviewCourse(null);
              setTestCourse(previewCourse);
            }}
          />
        </Suspense>
      ) : null}

      {testCourse ? (
        <Suspense
          fallback={
            <div className="absolute inset-0 z-20 flex items-center justify-center bg-[#2fa6d9] font-bold text-white">
              Loading 3D…
            </div>
          }
        >
          <TestPlay
            course={testCourse}
            onExit={() => setTestCourse(null)}
            onVerified={handleVerified}
            onPublish={
              draft.loggedOut
                ? undefined
                : () => {
                    setTestCourse(null);
                    setPublishStep('choose');
                  }
            }
          />
        </Suspense>
      ) : null}
    </main>
  );
};
