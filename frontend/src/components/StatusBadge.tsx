import { CheckCircle2, Clock, AlertTriangle, Sparkles, XCircle, ShieldCheck } from 'lucide-react';

const STATUS_META: Record<string, { label: string; color: string }> = {
  report_submitted: { label: 'Report Submitted', color: 'bg-slate-100 text-slate-700 border-slate-200' },
  ai_analysis_in_progress: { label: 'AI Analysis in Progress', color: 'bg-[#EEF0FF] text-[#4263EB] border-[#DCE1FF]' },
  potential_match_found: { label: 'Potential Match Found', color: 'bg-blue-50 text-blue-700 border-blue-200' },
  no_match_found: { label: 'No Match Yet', color: 'bg-slate-100 text-slate-600 border-slate-200' },
  ownership_verification_pending: { label: 'Verification Pending', color: 'bg-amber-50 text-amber-700 border-amber-200' },
  pending_verification: { label: 'Verification Pending', color: 'bg-amber-50 text-amber-700 border-amber-200' },
  verification_successful: { label: 'Verification Successful', color: 'bg-emerald-50 text-[#20B486] border-emerald-200' },
  verification_passed: { label: 'Verification Passed', color: 'bg-emerald-50 text-[#20B486] border-emerald-200' },
  verification_failed: { label: 'Verification Failed', color: 'bg-rose-50 text-rose-700 border-rose-200' },
  admin_review_required: { label: 'Admin Review Required', color: 'bg-purple-50 text-purple-700 border-purple-200' },
  admin_review: { label: 'Admin Review Required', color: 'bg-purple-50 text-purple-700 border-purple-200' },
  approved: { label: 'Approved', color: 'bg-emerald-50 text-[#20B486] border-emerald-200' },
  claim_rejected: { label: 'Claim Rejected', color: 'bg-rose-50 text-rose-700 border-rose-200' },
  rejected: { label: 'Claim Rejected', color: 'bg-rose-50 text-rose-700 border-rose-200' },
  awaiting_collection: { label: 'Awaiting Collection', color: 'bg-[#EEF0FF] text-[#4263EB] border-[#DCE1FF]' },
  item_recovered: { label: 'Item Recovered', color: 'bg-emerald-100 text-emerald-800 border-emerald-300' },
  recovered: { label: 'Item Recovered', color: 'bg-emerald-100 text-emerald-800 border-emerald-300' },
  closed: { label: 'Closed', color: 'bg-slate-200 text-slate-700 border-slate-300' },
};

export function StatusBadge({ status }: { status: string }) {
  const meta = STATUS_META[status] || {
    label: status.replace(/_/g, ' '),
    color: 'bg-slate-100 text-slate-700 border-slate-200',
  };
  return (
    <span className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-semibold border ${meta.color}`}>
      {status.includes('recovered') || status === 'approved' || status.includes('successful') || status.includes('passed') ? (
        <CheckCircle2 className="w-3.5 h-3.5" />
      ) : status.includes('failed') || status.includes('rejected') ? (
        <XCircle className="w-3.5 h-3.5" />
      ) : status.includes('admin') ? (
        <AlertTriangle className="w-3.5 h-3.5" />
      ) : status.includes('match') || status.includes('ai_') ? (
        <Sparkles className="w-3.5 h-3.5" />
      ) : (
        <Clock className="w-3.5 h-3.5" />
      )}
      {meta.label}
    </span>
  );
}

const TIMELINE_STEPS = [
  { key: 'report_submitted', label: 'Report Submitted' },
  { key: 'ai_analysis_in_progress', label: 'AI Analysis' },
  { key: 'potential_match_found', label: 'Match Found' },
  { key: 'ownership_verification_pending', label: 'Verification' },
  { key: 'verification_successful', label: 'Verified' },
  { key: 'awaiting_collection', label: 'Awaiting Collection' },
  { key: 'item_recovered', label: 'Item Recovered' },
  { key: 'closed', label: 'Closed' },
];

const STATUS_STEP_INDEX: Record<string, number> = {
  report_submitted: 0,
  ai_analysis_in_progress: 1,
  no_match_found: 1,
  potential_match_found: 2,
  ownership_verification_pending: 3,
  pending_verification: 3,
  admin_review_required: 3,
  admin_review: 3,
  verification_failed: 3,
  verification_successful: 4,
  verification_passed: 4,
  approved: 4,
  awaiting_collection: 5,
  item_recovered: 6,
  recovered: 6,
  closed: 7,
};

export function RecoveryTimeline({ currentStatus }: { currentStatus: string }) {
  const activeIdx = STATUS_STEP_INDEX[currentStatus] ?? 0;

  return (
    <div className="w-full overflow-x-auto pb-2">
      <div className="flex items-center justify-between min-w-[640px] gap-2">
        {TIMELINE_STEPS.map((step, idx) => {
          const isCompleted = idx <= activeIdx;
          const isCurrent = idx === activeIdx;
          return (
            <div key={step.key} className="flex-1 flex flex-col items-center relative">
              {idx > 0 && (
                <div
                  className={`absolute top-4 -left-1/2 w-full h-0.5 -z-10 ${
                    idx <= activeIdx ? 'bg-[#20B486]' : 'bg-slate-200'
                  }`}
                />
              )}
              <div
                className={`w-8 h-8 rounded-full flex items-center justify-center text-xs font-bold border-2 transition ${
                  isCurrent
                    ? 'bg-[#4263EB] text-white border-[#4263EB] ring-4 ring-[#EEF0FF]'
                    : isCompleted
                      ? 'bg-[#20B486] text-white border-[#20B486]'
                      : 'bg-white text-slate-400 border-slate-200'
                }`}
              >
                {isCompleted && !isCurrent ? <ShieldCheck className="w-4 h-4" /> : idx + 1}
              </div>
              <span
                className={`mt-2 text-[11px] text-center font-medium leading-tight ${
                  isCurrent ? 'text-[#4263EB] font-semibold' : isCompleted ? 'text-[#101B35]' : 'text-slate-400'
                }`}
              >
                {step.label}
              </span>
            </div>
          );
        })}
      </div>
    </div>
  );
}
