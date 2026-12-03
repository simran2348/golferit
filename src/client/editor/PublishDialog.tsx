import { courseNameError } from '../../shared/editor/buildCourse';
import { NAME_MAX_LENGTH } from '../../shared/editor/design';

export type PublishKind = 'community' | 'daily';

type PublishDialogProps = {
  name: string;
  onNameChange: (name: string) => void;
  kind: PublishKind;
  onKindChange: (kind: PublishKind) => void;
  step: 'choose' | 'publishing' | 'submitted';
  /** One course per player can wait for daily review. */
  dailyPending: boolean;
  onConfirm: () => void;
  onClose: () => void;
};

type OptionProps = {
  title: string;
  text: string;
  selected: boolean;
  disabled: boolean;
  onSelect: () => void;
};

const Option = ({ title, text, selected, disabled, onSelect }: OptionProps) => (
  <button
    type="button"
    role="radio"
    aria-checked={selected}
    disabled={disabled}
    onClick={onSelect}
    className={`rounded-2xl border-2 px-4 py-3 text-left transition disabled:opacity-50 ${
      selected
        ? 'border-emerald-600 bg-emerald-50'
        : 'border-slate-200 bg-white enabled:hover:border-slate-300'
    }`}
  >
    <span className="block font-extrabold text-slate-800">{title}</span>
    <span className="mt-0.5 block text-xs text-slate-600">{text}</span>
  </button>
);

const secondary =
  'w-full rounded-full bg-slate-100 py-2.5 font-bold text-slate-700 hover:bg-slate-200 disabled:opacity-50';

/** Name a verified course, then post it now or offer it as a daily. */
export const PublishDialog = ({
  name,
  onNameChange,
  kind,
  onKindChange,
  step,
  dailyPending,
  onConfirm,
  onClose,
}: PublishDialogProps) => {
  const busy = step === 'publishing';
  const nameError = courseNameError(name);
  // An empty field only needs its placeholder, not an error.
  const shownError = name.trim() ? nameError : null;
  return (
    <div className="absolute inset-0 z-30 flex items-center justify-center bg-sky-950/40 p-4 backdrop-blur-[2px]">
      <div
        role="dialog"
        aria-labelledby="publish-title"
        className="animate-notice-in max-h-full w-full max-w-sm overflow-y-auto rounded-3xl bg-white p-5 text-center shadow-2xl sm:p-6"
      >
        {step === 'submitted' ? (
          <p className="text-xs font-bold tracking-widest text-emerald-600 uppercase">
            Sent for review
          </p>
        ) : null}
        <h2
          id="publish-title"
          className="mt-1 truncate text-2xl font-black text-slate-800"
        >
          {step === 'submitted' ? name.trim() : 'Publish course'}
        </h2>
        {step === 'submitted' ? (
          <>
            <p className="mt-2 text-sm text-slate-600">
              The moderators will play your course and decide. You&apos;ll get a
              Reddit message either way. If it&apos;s approved, it joins the
              queue and is posted when its turn comes.
            </p>
            <button
              type="button"
              autoFocus
              onClick={onClose}
              className={`mt-5 ${secondary}`}
            >
              Done
            </button>
          </>
        ) : (
          <>
            <label className="mt-4 block text-left">
              <span className="text-sm font-bold text-slate-700">
                Course name
              </span>
              <input
                value={name}
                onChange={(e) => onNameChange(e.target.value)}
                maxLength={NAME_MAX_LENGTH}
                disabled={busy}
                autoFocus={!name}
                autoComplete="off"
                enterKeyHint="done"
                placeholder="Name your course"
                aria-invalid={shownError !== null}
                aria-describedby={shownError ? 'name-error' : undefined}
                className="mt-1 w-full rounded-xl border-2 border-slate-200 bg-white px-3 py-2 text-base font-bold text-slate-800 outline-none select-text placeholder:font-medium placeholder:text-slate-400 focus:border-emerald-600 aria-invalid:border-red-500"
              />
            </label>
            {shownError ? (
              <p
                id="name-error"
                role="alert"
                className="mt-1 text-left text-xs font-semibold text-red-600"
              >
                {shownError}
              </p>
            ) : null}
            <div
              role="radiogroup"
              aria-label="How to publish"
              className="mt-4 flex flex-col gap-2"
            >
              <Option
                title="Community course"
                text="Posted right away, credited to you, with its own leaderboard."
                selected={kind === 'community'}
                disabled={busy}
                onSelect={() => onKindChange('community')}
              />
              <Option
                title="Daily challenge"
                text={
                  dailyPending
                    ? 'You already have a course waiting for review. You can send another once it’s decided.'
                    : 'Moderators review it first. If approved, it becomes a daily when its turn comes. Your own score won’t be ranked that day, but your streak counts.'
                }
                selected={kind === 'daily'}
                disabled={busy || dailyPending}
                onSelect={() => onKindChange('daily')}
              />
            </div>
            <div className="mt-5 flex flex-col gap-2">
              <button
                type="button"
                disabled={busy || nameError !== null}
                onClick={onConfirm}
                className="w-full rounded-full bg-emerald-600 py-3 font-extrabold text-white shadow-[0_4px_0_#047857] enabled:hover:bg-emerald-500 disabled:bg-slate-400 disabled:shadow-none"
              >
                {busy
                  ? 'Sending…'
                  : kind === 'daily'
                    ? 'Send for review'
                    : 'Publish now'}
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={onClose}
                className={secondary}
              >
                Keep editing
              </button>
            </div>
          </>
        )}
      </div>
    </div>
  );
};
