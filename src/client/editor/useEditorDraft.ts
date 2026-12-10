import {
  useCallback,
  useEffect,
  useMemo,
  useReducer,
  useRef,
  useState,
} from 'react';
import {
  PLACEHOLDER_NAME,
  createStarterDesign,
  parseDesign,
  withOneWayPortals,
  withoutRetiredItems,
  type CourseDesign,
} from '../../shared/editor/design';
import { ApiError, fetchDraft, saveDraft } from '../services/api';
import { applyTool, type Tool } from './tools';

const HISTORY_LIMIT = 50;
const AUTOSAVE_DELAY_MS = 1000;

/** Unnamed: the creator names the course when publishing. */
const newDesign = (): CourseDesign => ({ ...createStarterDesign(), name: '' });
const STARTER_JSON = JSON.stringify(newDesign());

/** Older drafts were saved with the placeholder as their name. */
const withoutPlaceholderName = (design: CourseDesign): CourseDesign =>
  design.name === PLACEHOLDER_NAME ? { ...design, name: '' } : design;

export type SaveStatus =
  'loading' | 'idle' | 'saving' | 'saved' | 'unauthenticated' | 'error';

type State = { design: CourseDesign; past: CourseDesign[]; revision: number };

type Action =
  | { type: 'load'; design: CourseDesign }
  | { type: 'strokeStart' }
  | {
      type: 'paint';
      tool: Tool;
      col: number;
      row: number;
      strokeStart: boolean;
    }
  | { type: 'setName'; name: string }
  | { type: 'setPar'; par: number }
  | { type: 'undo' }
  | { type: 'reset' };

const reducer = (state: State, action: Action): State => {
  switch (action.type) {
    case 'load':
      return { design: action.design, past: [], revision: 0 };
    case 'strokeStart':
      // Snapshot before a stroke; dropped again if the stroke changes nothing.
      return {
        ...state,
        past: [...state.past, state.design].slice(-HISTORY_LIMIT),
      };
    case 'paint': {
      const next = applyTool(
        state.design,
        action.tool,
        action.col,
        action.row,
        action.strokeStart
      );
      return next === state.design
        ? state
        : { ...state, design: next, revision: state.revision + 1 };
    }
    case 'setName':
      return {
        ...state,
        design: { ...state.design, name: action.name },
        revision: state.revision + 1,
      };
    case 'setPar':
      return {
        ...state,
        design: { ...state.design, par: action.par },
        revision: state.revision + 1,
      };
    case 'reset':
      // Back to the starter course; undoable like any other edit.
      return {
        design: newDesign(),
        past: [...state.past, state.design].slice(-HISTORY_LIMIT),
        revision: state.revision + 1,
      };
    case 'undo': {
      // Skip snapshots identical to the current design (no-op strokes).
      const past = [...state.past];
      let previous = past.pop();
      while (previous === state.design && past.length > 0)
        previous = past.pop();
      if (!previous || previous === state.design) return { ...state, past };
      // Undo is for the layout: keep a name typed since that snapshot.
      return {
        design: { ...previous, name: state.design.name || previous.name },
        past,
        revision: state.revision + 1,
      };
    }
  }
};

/**
 * Editor state: the design, undo history and server autosave. Drafts live in
 * Redis (not localStorage), so they survive app updates and follow the user
 * across devices.
 *
 * The editor always opens on a fresh starter course. The last saved draft is
 * offered via `resumeDraft` until the first edit, which autosaves over it.
 */
export const useEditorDraft = () => {
  const [state, dispatch] = useReducer(reducer, {
    design: newDesign(),
    past: [],
    revision: 0,
  });
  const [saveStatus, setSaveStatus] = useState<SaveStatus>('loading');
  const [savedDraft, setSavedDraft] = useState<CourseDesign | null>(null);
  /** The server said nobody is logged in: nothing can be saved or published. */
  const [loggedOut, setLoggedOut] = useState(false);
  /** A course of theirs is already waiting for daily review. */
  const [dailyPending, setDailyPending] = useState(false);
  const canSave = useRef(true);

  useEffect(() => {
    let cancelled = false;
    fetchDraft()
      .then(({ design, dailyPending: pending }) => {
        if (cancelled) return;
        setDailyPending(pending);
        // Don't open it: keep it on offer so the user can choose.
        const parsed = design ? parseDesign(design) : null;
        setSavedDraft(
          parsed &&
            withoutPlaceholderName(
              withOneWayPortals(withoutRetiredItems(parsed))
            )
        );
        setSaveStatus('idle');
      })
      .catch((error: unknown) => {
        if (cancelled) return;
        const unauthenticated =
          error instanceof ApiError && error.code === 'unauthenticated';
        canSave.current = !unauthenticated;
        setLoggedOut(unauthenticated);
        setSaveStatus(unauthenticated ? 'unauthenticated' : 'error');
      });
    return () => {
      cancelled = true;
    };
  }, []);

  // Debounced autosave after edits (revision 0 = freshly loaded).
  const { design, revision } = state;
  useEffect(() => {
    if (revision === 0 || !canSave.current) return;
    const timer = window.setTimeout(() => {
      setSaveStatus('saving');
      saveDraft(design)
        .then(() => setSaveStatus('saved'))
        .catch((error: unknown) => {
          const unauthenticated =
            error instanceof ApiError && error.code === 'unauthenticated';
          if (unauthenticated) {
            canSave.current = false;
            setLoggedOut(true);
          }
          setSaveStatus(unauthenticated ? 'unauthenticated' : 'error');
        });
    }, AUTOSAVE_DELAY_MS);
    return () => window.clearTimeout(timer);
  }, [design, revision]);

  const isStarter = useMemo(
    () => JSON.stringify(design) === STARTER_JSON,
    [design]
  );

  const resumeDraft = useCallback(() => {
    if (!savedDraft) return;
    dispatch({ type: 'load', design: savedDraft });
    setSavedDraft(null);
    // What the server holds (minus any retired items).
    setSaveStatus('saved');
  }, [savedDraft]);

  return {
    design,
    /** Saved draft can still be opened (nothing edited yet). */
    canResume: savedDraft !== null && revision === 0,
    resumeDraft,
    canUndo: state.past.some((d) => d !== design),
    saveStatus,
    loggedOut,
    dailyPending,
    markDailyPending: useCallback(() => setDailyPending(true), []),
    strokeStart: useCallback(() => dispatch({ type: 'strokeStart' }), []),
    paint: useCallback(
      (tool: Tool, col: number, row: number, strokeStart: boolean) =>
        dispatch({ type: 'paint', tool, col, row, strokeStart }),
      []
    ),
    setName: useCallback(
      (name: string) => dispatch({ type: 'setName', name }),
      []
    ),
    setPar: useCallback((par: number) => dispatch({ type: 'setPar', par }), []),
    undo: useCallback(() => dispatch({ type: 'undo' }), []),
    /** Nothing to reset when the design already is the starter course. */
    canReset: !isStarter,
    reset: useCallback(() => dispatch({ type: 'reset' }), []),
  };
};
