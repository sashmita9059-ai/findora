import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { GitCompareArrows, MapPin, Calendar, ShieldCheck, Sparkles, ArrowRight } from 'lucide-react';
import { AppLayout } from '../components/Layout';
import { StatusBadge } from '../components/StatusBadge';
import { api, getAuthorizedImageUrl } from '../lib/api';

interface MatchItem {
  id: string;
  totalScore: number;
  confidenceTier: 'high' | 'medium' | 'low';
  scores: {
    image: number;
    description: number;
    category: number;
    location: number;
    time: number;
    characteristics: number;
  };
  explanation: {
    summary: string;
    factors: Array<{ factor: string; weight: number; score: number; detail: string }>;
  };
  canClaim: boolean;
  claim: { id: string; claimCode: string; status: string; verificationScore: number } | null;
  lostItem: {
    id: string;
    reportCode: string;
    itemName: string;
    category: string;
    description: string;
    location: string;
    timestamp: string;
    status: string;
    images: Array<{ id: string; url: string; detectedObject: string; primaryColor: string }>;
  };
  foundItem: {
    id: string;
    reportCode: string;
    itemName: string;
    category: string;
    description: string;
    visibleCharacteristics: string;
    location: string;
    timestamp: string;
    possessionStatus: string;
    status: string;
    images: Array<{ id: string; url: string; detectedObject: string; primaryColor: string }>;
  };
}

export default function MatchesPage() {
  const navigate = useNavigate();
  const [matches, setMatches] = useState<MatchItem[]>([]);
  const [tierFilter, setTierFilter] = useState<string>('');
  const [selectedMatch, setSelectedMatch] = useState<MatchItem | null>(null);
  const [claimingId, setClaimingId] = useState<string | null>(null);
  const [error, setError] = useState('');

  const loadMatches = async () => {
    const query = tierFilter ? `?tier=${tierFilter}` : '';
    const data = await api.get<{ matches: MatchItem[] }>(`/api/matches${query}`);
    setMatches(data.matches);
  };

  useEffect(() => {
    loadMatches().catch(() => {});
  }, [tierFilter]);

  const handleInitiateClaim = async (match: MatchItem) => {
    setError('');
    if (match.claim) {
      navigate(`/verify/${match.claim.id}`);
      return;
    }
    setClaimingId(match.id);
    try {
      const res = await api.post<{ claim: { id: string } }>('/api/claims', { matchId: match.id });
      navigate(`/verify/${res.claim.id}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to start ownership verification');
    } finally {
      setClaimingId(null);
    }
  };

  return (
    <AppLayout>
      <div className="space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <h1 className="text-2xl font-extrabold text-[#101B35]">AI Matching Dashboard</h1>
            <p className="text-sm text-slate-600 mt-1">
              Transparent multi-factor match scores comparing visual embeddings, descriptions, campus zones, and timestamps.
            </p>
          </div>
          <div className="flex gap-2">
            {[
              { label: 'All Tiers', value: '' },
              { label: 'High Confidence', value: 'high' },
              { label: 'Medium', value: 'medium' },
            ].map((btn) => (
              <button
                key={btn.label}
                onClick={() => setTierFilter(btn.value)}
                className={`px-3.5 py-2 rounded-xl text-xs font-semibold transition ${
                  tierFilter === btn.value
                    ? 'bg-[#4263EB] text-white'
                    : 'bg-white border border-slate-200 text-slate-600 hover:bg-slate-50'
                }`}
              >
                {btn.label}
              </button>
            ))}
          </div>
        </div>

        {error && (
          <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs font-medium">
            {error}
          </div>
        )}

        {matches.length === 0 ? (
          <div className="card-surface p-12 text-center space-y-3">
            <GitCompareArrows className="w-10 h-10 text-slate-300 mx-auto" />
            <h2 className="font-bold text-lg">No AI matches available yet</h2>
            <p className="text-sm text-slate-500 max-w-md mx-auto">
              When the Matchmaking Agent discovers high or medium confidence matches for your lost or found items, they appear here automatically.
            </p>
          </div>
        ) : (
          <div className="grid gap-5">
            {matches.map((m) => {
              const pct = Math.round(m.totalScore * 100);
              const lostImg = m.lostItem.images[0];
              const foundImg = m.foundItem.images[0];
              return (
                <div key={m.id} className="card-surface p-5 sm:p-6 space-y-5">
                  <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-4">
                    <div className="flex items-center gap-3">
                      <span
                        className={`px-3 py-1.5 rounded-xl text-sm font-extrabold ${
                          m.confidenceTier === 'high'
                            ? 'bg-emerald-50 text-[#20B486] border border-emerald-200'
                            : 'bg-[#EEF0FF] text-[#4263EB] border border-[#DCE1FF]'
                        }`}
                      >
                        {pct}% {m.confidenceTier.toUpperCase()} MATCH
                      </span>
                      <span className="text-xs font-medium text-slate-500">
                        {m.lostItem.reportCode} ↔ {m.foundItem.reportCode}
                      </span>
                    </div>
                    <div className="flex items-center gap-2">
                      {m.claim ? <StatusBadge status={m.claim.status} /> : <StatusBadge status="potential_match_found" />}
                    </div>
                  </div>

                  <div className="grid md:grid-cols-2 gap-5">
                    {/* Lost side */}
                    <div className="p-4 rounded-2xl bg-slate-50 border border-slate-200/70 flex gap-4">
                      {lostImg ? (
                        <img
                          src={getAuthorizedImageUrl(lostImg.url)}
                          alt={m.lostItem.itemName}
                          className="w-20 h-20 rounded-xl object-cover bg-white border border-slate-200 shrink-0"
                        />
                      ) : (
                        <div className="w-20 h-20 rounded-xl bg-slate-200/70 flex items-center justify-center text-[11px] text-slate-500 shrink-0">
                          No Photo
                        </div>
                      )}
                      <div className="min-w-0 space-y-1">
                        <span className="text-[10px] font-bold uppercase tracking-wider text-rose-600">Lost Report</span>
                        <h3 className="font-bold text-sm text-[#101B35] truncate">{m.lostItem.itemName}</h3>
                        <p className="text-xs text-slate-600 line-clamp-2">{m.lostItem.description}</p>
                        <div className="flex flex-wrap gap-3 pt-1 text-[11px] text-slate-500">
                          <span className="inline-flex items-center gap-1"><MapPin className="w-3 h-3" /> {m.lostItem.location}</span>
                          <span className="inline-flex items-center gap-1"><Calendar className="w-3 h-3" /> {new Date(m.lostItem.timestamp).toLocaleDateString()}</span>
                        </div>
                      </div>
                    </div>

                    {/* Found side (public summary only) */}
                    <div className="p-4 rounded-2xl bg-[#EEF0FF]/40 border border-[#DCE1FF] flex gap-4">
                      {foundImg ? (
                        <img
                          src={getAuthorizedImageUrl(foundImg.url)}
                          alt={m.foundItem.itemName}
                          className="w-20 h-20 rounded-xl object-cover bg-white border border-slate-200 shrink-0"
                        />
                      ) : (
                        <div className="w-20 h-20 rounded-xl bg-slate-200/70 flex items-center justify-center text-[11px] text-slate-500 shrink-0">
                          No Photo
                        </div>
                      )}
                      <div className="min-w-0 space-y-1">
                        <span className="text-[10px] font-bold uppercase tracking-wider text-[#20B486]">Found Submission</span>
                        <h3 className="font-bold text-sm text-[#101B35] truncate">{m.foundItem.itemName}</h3>
                        <p className="text-xs text-slate-600 line-clamp-2">{m.foundItem.description}</p>
                        <div className="flex flex-wrap gap-3 pt-1 text-[11px] text-slate-500">
                          <span className="inline-flex items-center gap-1"><MapPin className="w-3 h-3" /> {m.foundItem.location}</span>
                          <span className="inline-flex items-center gap-1"><Calendar className="w-3 h-3" /> {new Date(m.foundItem.timestamp).toLocaleDateString()}</span>
                        </div>
                      </div>
                    </div>
                  </div>

                  {/* Factor Breakdown Bars */}
                  <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3 pt-1">
                    {[
                      { label: 'Image', score: m.scores.image },
                      { label: 'Description', score: m.scores.description },
                      { label: 'Category', score: m.scores.category },
                      { label: 'Location', score: m.scores.location },
                      { label: 'Time', score: m.scores.time },
                      { label: 'Attributes', score: m.scores.characteristics },
                    ].map((f) => (
                      <div key={f.label} className="p-2.5 rounded-xl bg-slate-50 border border-slate-200/70">
                        <div className="flex justify-between text-[11px] font-semibold text-slate-700 mb-1">
                          <span>{f.label}</span>
                          <span>{Math.round(f.score * 100)}%</span>
                        </div>
                        <div className="h-1.5 rounded-full bg-slate-200 overflow-hidden">
                          <div className="h-full bg-[#4263EB] rounded-full" style={{ width: `${Math.round(f.score * 100)}%` }} />
                        </div>
                      </div>
                    ))}
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
                    <button
                      onClick={() => setSelectedMatch(selectedMatch?.id === m.id ? null : m)}
                      className="btn-outline text-xs"
                    >
                      <Sparkles className="w-3.5 h-3.5 text-[#4263EB]" />
                      {selectedMatch?.id === m.id ? 'Hide AI Explanation' : 'View Matching Explanation'}
                    </button>

                    {m.canClaim && (
                      <button
                        onClick={() => handleInitiateClaim(m)}
                        disabled={claimingId === m.id}
                        className="btn-primary"
                      >
                        <ShieldCheck className="w-4 h-4" />
                        {m.claim
                          ? 'Continue Ownership Verification'
                          : claimingId === m.id
                            ? 'Generating Questions...'
                            : 'Verify Ownership & Claim'}
                        <ArrowRight className="w-4 h-4" />
                      </button>
                    )}
                  </div>

                  {selectedMatch?.id === m.id && (
                    <div className="p-4 rounded-2xl bg-[#101B35] text-white space-y-2.5 text-xs">
                      <p className="font-bold text-[#EEF0FF]">{m.explanation.summary}</p>
                      <div className="grid sm:grid-cols-2 gap-2.5">
                        {m.explanation.factors.map((fac) => (
                          <div key={fac.factor} className="p-2.5 rounded-xl bg-white/5 border border-white/10">
                            <div className="flex justify-between font-semibold">
                              <span>{fac.factor} (wt {Math.round(fac.weight * 100)}%)</span>
                              <span className="text-[#20B486]">{Math.round(fac.score * 100)}%</span>
                            </div>
                            <p className="text-slate-300 mt-1">{fac.detail}</p>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>
    </AppLayout>
  );
}
