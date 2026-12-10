import React, { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { ShieldCheck, Lock, CheckCircle2, AlertTriangle, ArrowRight } from 'lucide-react';
import { AppLayout } from '../components/Layout';
import { StatusBadge } from '../components/StatusBadge';
import { api, getAuthorizedImageUrl } from '../lib/api';

interface ClaimDetails {
  claim: {
    id: string;
    claim_code: string;
    status: string;
    verification_score: number;
    lost_name: string;
    found_name: string;
    found_location: string;
    possession_status: string;
    total_score: number;
  };
  questions: Array<{
    id: string;
    questionText: string;
    hint: string | null;
    questionOrder: number;
  }>;
  attempts: Array<{
    id: string;
    question_id: string;
    submitted_answer: string;
    similarity_score: number;
    is_match: number;
    evaluation_notes: string;
  }>;
  recovery: { id: string; handover_code: string; collection_location: string } | null;
  foundImages: Array<{ id: string; url: string }>;
}

export default function VerificationPage() {
  const { claimId } = useParams<{ claimId: string }>();
  const [data, setData] = useState<ClaimDetails | null>(null);
  const [answers, setAnswers] = useState<Record<string, string>>({});
  const [submitting, setSubmitting] = useState(false);
  const [evalOutput, setEvalOutput] = useState<{
    averageScore: number;
    outcome: string;
    requiresStaffReview: boolean;
  } | null>(null);
  const [error, setError] = useState('');

  const load = async () => {
    if (!claimId) return;
    const res = await api.get<ClaimDetails>(`/api/claims/${claimId}`);
    setData(res);
  };

  useEffect(() => {
    load().catch((err) => setError(err instanceof Error ? err.message : 'Failed to load verification'));
  }, [claimId]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!data || !claimId) return;
    setError('');
    setSubmitting(true);
    try {
      const payload = data.questions.map((q) => ({
        questionId: q.id,
        answer: answers[q.id] || '',
      }));
      const res = await api.post<{
        averageScore: number;
        outcome: string;
        requiresStaffReview: boolean;
      }>(`/api/claims/${claimId}/verify`, { answers: payload });
      setEvalOutput(res);
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Verification submission failed');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <AppLayout>
      <div className="max-w-3xl mx-auto space-y-6">
        <div>
          <h1 className="text-2xl font-extrabold text-[#101B35]">Ownership Verification</h1>
          <p className="text-sm text-slate-600 mt-1">
            Answer confidential questions generated from private clues. Protected details are never disclosed.
          </p>
        </div>

        {error && (
          <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs font-medium">
            {error}
          </div>
        )}

        {data && (
          <>
            <div className="card-surface p-6 flex flex-col sm:flex-row gap-5 items-start sm:items-center justify-between">
              <div className="flex items-center gap-4">
                {data.foundImages[0] && (
                  <img
                    src={getAuthorizedImageUrl(data.foundImages[0].url)}
                    alt={data.claim.found_name}
                    className="w-16 h-16 rounded-xl object-cover border border-slate-200"
                  />
                )}
                <div>
                  <p className="text-xs font-mono text-slate-500">{data.claim.claim_code}</p>
                  <h2 className="font-bold text-lg text-[#101B35]">{data.claim.lost_name}</h2>
                  <p className="text-xs text-slate-600">
                    Found at {data.claim.found_location} • Match Confidence {Math.round(data.claim.total_score * 100)}%
                  </p>
                </div>
              </div>
              <StatusBadge status={data.claim.status} />
            </div>

            {evalOutput && (
              <div
                className={`card-surface p-5 border-2 ${
                  evalOutput.outcome === 'verification_passed'
                    ? 'border-[#20B486] bg-emerald-50/40'
                    : evalOutput.outcome === 'admin_review'
                      ? 'border-amber-400 bg-amber-50/40'
                      : 'border-rose-300 bg-rose-50/40'
                }`}
              >
                <div className="flex items-start gap-3">
                  {evalOutput.outcome === 'verification_passed' ? (
                    <CheckCircle2 className="w-6 h-6 text-[#20B486] shrink-0" />
                  ) : (
                    <AlertTriangle className="w-6 h-6 text-amber-600 shrink-0" />
                  )}
                  <div className="space-y-1">
                    <p className="font-bold text-sm">
                      AI Verification Score: {Math.round(evalOutput.averageScore * 100)}%
                    </p>
                    <p className="text-xs text-slate-700">
                      {evalOutput.outcome === 'verification_passed' && evalOutput.requiresStaffReview
                        ? 'Your answers passed verification! Because this is a high-value item category, campus staff will review and release collection instructions shortly.'
                        : evalOutput.outcome === 'verification_passed'
                          ? 'Verification successful! Collection details are now ready.'
                          : evalOutput.outcome === 'admin_review'
                            ? 'Partial match detected. Your claim has been escalated for Administrator review.'
                            : 'Verification score below threshold. You may retry or wait for staff review.'}
                    </p>
                  </div>
                </div>
              </div>
            )}

            {data.recovery && (
              <div className="card-surface p-5 bg-[#EEF0FF] border-[#DCE1FF] flex items-center justify-between gap-4">
                <div>
                  <p className="text-xs font-bold text-[#4263EB] uppercase">Collection Ready</p>
                  <p className="text-sm font-semibold text-[#101B35]">{data.recovery.collection_location}</p>
                  <p className="text-xs text-slate-600">Handover Code: <strong className="font-mono">{data.recovery.handover_code}</strong></p>
                </div>
                <Link to="/recovery" className="btn-primary">
                  Track Recovery <ArrowRight className="w-4 h-4" />
                </Link>
              </div>
            )}

            <form onSubmit={handleSubmit} className="card-surface p-6 space-y-5">
              <div className="flex items-center gap-2 text-xs font-bold text-[#4263EB]">
                <Lock className="w-4 h-4" />
                Confidential Verification Questions ({data.questions.length})
              </div>

              {data.questions.map((q) => (
                <div key={q.id} className="space-y-1.5">
                  <label className="block text-sm font-semibold text-[#101B35]">
                    {q.questionOrder}. {q.questionText}
                  </label>
                  {q.hint && <p className="text-xs text-slate-500">Hint: {q.hint}</p>}
                  <input
                    type="text"
                    required
                    value={answers[q.id] || ''}
                    onChange={(e) => setAnswers({ ...answers, [q.id]: e.target.value })}
                    placeholder="Enter your exact identifying detail..."
                    className="input-field"
                  />
                </div>
              ))}

              <button type="submit" disabled={submitting} className="btn-primary w-full py-3">
                <ShieldCheck className="w-4 h-4" />
                {submitting ? 'Evaluating Ownership Proof...' : 'Submit Verification Answers'}
              </button>
            </form>
          </>
        )}
      </div>
    </AppLayout>
  );
}
