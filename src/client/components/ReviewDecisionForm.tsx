import { useState } from 'react';
import { REVIEW_REMARKS_MAX_LENGTH } from '../../shared/api';

export type ReviewVerdict = 'approve' | 'reject';

type ReviewDecisionFormProps = {
  author: string;
  busy: boolean;
  /** Which buttons to offer, in this order. */
  verdicts: readonly ReviewVerdict[];
  onDecide: (verdict: ReviewVerdict, remarks: string) => void;
};

const BUTTON: Record<ReviewVerdict, { label: string; className: string }> = {
  approve: {
    label: 'Accept',
    className:
      'bg-emerald-600 text-white shadow-[0_4px_0_#047857] hover:bg-emerald-500',
  },
  reject: {
    label: 'Reject',
    className:
      'bg-red-600 text-white shadow-[0_4px_0_#b91c1c] hover:bg-red-500',
  },
};

/**
 * Remarks for the creator, then Accept and/or Reject. The remarks go into the
 * modmail the creator gets about the decision.
 */
export const ReviewDecisionForm = ({
  author,
  busy,
  verdicts,
  onDecide,
}: ReviewDecisionFormProps) => {
  const [remarks, setRemarks] = useState('');
  return (
    <div className="flex flex-col gap-3 text-left">
      <label className="block text-sm font-semibold text-slate-600">
        Remarks for u/{author}{' '}
        <span className="font-normal text-slate-400">(optional)</span>
        <textarea
          value={remarks}
          onChange={(event) => setRemarks(event.target.value)}
          maxLength={REVIEW_REMARKS_MAX_LENGTH}
          rows={3}
          placeholder="Sent to the creator with your decision"
          className="mt-1 block w-full resize-none rounded-xl border-2 border-slate-200 px-3 py-2 text-base font-normal text-slate-800 outline-none focus:border-sky-500"
        />
      </label>
      <div className="flex gap-2">
        {verdicts.map((verdict) => (
          <button
            key={verdict}
            type="button"
            disabled={busy}
            onClick={() => onDecide(verdict, remarks.trim())}
            className={`flex-1 cursor-pointer rounded-full py-3 font-extrabold transition active:translate-y-1 active:shadow-none disabled:opacity-50 ${BUTTON[verdict].className}`}
          >
            {BUTTON[verdict].label}
          </button>
        ))}
      </div>
    </div>
  );
};
