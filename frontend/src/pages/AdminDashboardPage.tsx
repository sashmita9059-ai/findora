import React, { useEffect, useState } from 'react';
import {
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  ResponsiveContainer,
  PieChart,
  Pie,
  Cell,
} from 'recharts';
import {
  Users,
  SearchX,
  PackageCheck,
  GitCompareArrows,
  CheckCircle2,
  AlertTriangle,
  Cpu,
  Sliders,
  RefreshCw,
  Plus,
} from 'lucide-react';
import { AppLayout } from '../components/Layout';
import { StatusBadge } from '../components/StatusBadge';
import { api } from '../lib/api';

interface AdminOverview {
  metrics: {
    totalUsers: number;
    totalLost: number;
    totalFound: number;
    successfulMatches: number;
    recoveredItems: number;
    pendingClaims: number;
    reviewRequiredCount: number;
  };
  charts: {
    byCategory: Array<{ name: string; lostCount: number; foundCount: number }>;
    confidenceDistribution: Array<{ tier: string; count: number }>;
  };
  recentReports: Array<{
    type: string;
    id: string;
    report_code: string;
    item_name: string;
    location: string;
    status: string;
    reporter_name: string;
    created_at: string;
  }>;
}

interface MatchingWeights {
  image: number;
  description: number;
  category: number;
  location: number;
  time: number;
  characteristics: number;
}

const PIE_COLORS = ['#20B486', '#4263EB', '#94A3B8'];

export default function AdminDashboardPage() {
  const [overview, setOverview] = useState<AdminOverview | null>(null);
  const [claims, setClaims] = useState<
    Array<{
      id: string;
      claim_code: string;
      status: string;
      verification_score: number;
      lost_name: string;
      found_name: string;
      claimant_name: string;
      private_ownership_clues: string;
      private_sensitive_details: string;
      attempts: Array<{ question_text: string; submitted_answer: string; similarity_score: number; is_match: number }>;
    }>
  >([]);
  const [users, setUsers] = useState<
    Array<{ id: string; email: string; role: string; full_name: string; is_active: number; department: string }>
  >([]);
  const [agents, setAgents] = useState<
    Array<{ id: string; agent_name: string; trigger_type: string; status: string; duration_ms: number; created_at: string }>
  >([]);
  const [logs, setLogs] = useState<Array<{ id: string; action: string; entity_type: string; actor_email: string; created_at: string }>>([]);
  const [weights, setWeights] = useState<MatchingWeights>({
    image: 0.35,
    description: 0.25,
    category: 0.15,
    location: 0.10,
    time: 0.10,
    characteristics: 0.05,
  });
  const [newCategory, setNewCategory] = useState('');
  const [tab, setTab] = useState<'overview' | 'claims' | 'agents' | 'users' | 'config'>('overview');
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');

  const loadAll = async () => {
    const [ov, clm, usr, agt, lg, wt] = await Promise.all([
      api.get<AdminOverview>('/api/admin/overview'),
      api.get<{ claims: typeof claims }>('/api/admin/claims'),
      api.get<{ users: typeof users }>('/api/admin/users'),
      api.get<{ tasks: typeof agents }>('/api/admin/agents'),
      api.get<{ logs: typeof logs }>('/api/admin/logs'),
      api.get<{ weights: MatchingWeights }>('/api/admin/weights'),
    ]);
    setOverview(ov);
    setClaims(clm.claims);
    setUsers(usr.users);
    setAgents(agt.tasks);
    setLogs(lg.logs);
    if (wt.weights) setWeights(wt.weights);
  };

  useEffect(() => {
    loadAll().catch(() => {});
  }, []);

  const handleClaimDecision = async (claimId: string, decision: 'approve' | 'reject') => {
    setError('');
    await api.post(`/api/admin/claims/${claimId}/decision`, {
      decision,
      notes: decision === 'approve' ? 'Approved after administrator verification review.' : 'Insufficient proof of ownership.',
    });
    setNotice(`Claim ${decision === 'approve' ? 'approved' : 'rejected'}.`);
    await loadAll();
  };

  const handleSaveWeights = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    try {
      await api.put('/api/admin/weights', weights);
      await api.post('/api/matches/re-evaluate');
      setNotice('Matching weights saved and all active reports re-evaluated.');
      await loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update weights');
    }
  };

  const handleAddCategory = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newCategory.trim()) return;
    await api.post('/api/admin/categories', { name: newCategory });
    setNewCategory('');
    setNotice('Category added.');
    await loadAll();
  };

  const toggleUserActive = async (u: { id: string; is_active: number }) => {
    await api.patch(`/api/admin/users/${u.id}`, { isActive: u.is_active === 0 });
    await loadAll();
  };

  const metrics = overview?.metrics;

  return (
    <AppLayout>
      <div className="space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <h1 className="text-2xl font-extrabold text-[#101B35]">Administrator Command Console</h1>
            <p className="text-sm text-slate-600 mt-1">
              Monitor AI agent execution, resolve disputed claims, configure matching weights, and audit system activity.
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            {(['overview', 'claims', 'agents', 'users', 'config'] as const).map((t) => (
              <button
                key={t}
                onClick={() => setTab(t)}
                className={`px-3.5 py-2 rounded-xl text-xs font-semibold capitalize ${
                  tab === t ? 'bg-[#4263EB] text-white' : 'bg-white border border-slate-200 text-slate-600'
                }`}
              >
                {t}
              </button>
            ))}
          </div>
        </div>

        {notice && <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-[#20B486] text-xs font-semibold">{notice}</div>}
        {error && <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs">{error}</div>}

        {/* KPI Cards */}
        {metrics && (
          <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-4">
            {[
              { label: 'Users', value: metrics.totalUsers, icon: Users },
              { label: 'Lost Items', value: metrics.totalLost, icon: SearchX },
              { label: 'Found Items', value: metrics.totalFound, icon: PackageCheck },
              { label: 'AI Matches', value: metrics.successfulMatches, icon: GitCompareArrows },
              { label: 'Recovered', value: metrics.recoveredItems, icon: CheckCircle2 },
              { label: 'Review Queue', value: metrics.reviewRequiredCount, icon: AlertTriangle },
            ].map((k) => {
              const Icon = k.icon;
              return (
                <div key={k.label} className="card-surface p-4 space-y-2">
                  <Icon className="w-5 h-5 text-[#4263EB]" />
                  <p className="text-2xl font-extrabold">{k.value}</p>
                  <p className="text-xs text-slate-500 font-medium">{k.label}</p>
                </div>
              );
            })}
          </div>
        )}

        {tab === 'overview' && overview && (
          <div className="space-y-6">
            <div className="grid lg:grid-cols-12 gap-6">
              <div className="lg:col-span-8 card-surface p-6 space-y-4">
                <h2 className="font-bold text-base">Reports by Category</h2>
                <div className="h-72">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={overview.charts.byCategory}>
                      <XAxis dataKey="name" tick={{ fontSize: 11 }} />
                      <YAxis allowDecimals={false} tick={{ fontSize: 11 }} />
                      <Tooltip />
                      <Bar dataKey="lostCount" name="Lost" fill="#4263EB" radius={[6, 6, 0, 0]} />
                      <Bar dataKey="foundCount" name="Found" fill="#20B486" radius={[6, 6, 0, 0]} />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              </div>

              <div className="lg:col-span-4 card-surface p-6 space-y-4">
                <h2 className="font-bold text-base">Match Confidence Tiers</h2>
                <div className="h-72">
                  <ResponsiveContainer width="100%" height="100%">
                    <PieChart>
                      <Pie
                        data={overview.charts.confidenceDistribution}
                        dataKey="count"
                        nameKey="tier"
                        cx="50%"
                        cy="50%"
                        outerRadius={85}
                        label
                      >
                        {overview.charts.confidenceDistribution.map((_entry, idx) => (
                          <Cell key={idx} fill={PIE_COLORS[idx % PIE_COLORS.length]} />
                        ))}
                      </Pie>
                      <Tooltip />
                    </PieChart>
                  </ResponsiveContainer>
                </div>
              </div>
            </div>

            <div className="card-surface p-6 space-y-4">
              <h2 className="font-bold text-base">Recent Platform Reports</h2>
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="text-slate-500 border-b border-slate-200">
                    <tr>
                      <th className="py-2 pr-4">Code</th>
                      <th className="py-2 pr-4">Type</th>
                      <th className="py-2 pr-4">Item</th>
                      <th className="py-2 pr-4">Reporter</th>
                      <th className="py-2 pr-4">Location</th>
                      <th className="py-2">Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {overview.recentReports.map((r) => (
                      <tr key={`${r.type}-${r.id}`}>
                        <td className="py-2.5 pr-4 font-mono">{r.report_code}</td>
                        <td className="py-2.5 pr-4 uppercase font-bold text-[11px]">{r.type}</td>
                        <td className="py-2.5 pr-4 font-semibold">{r.item_name}</td>
                        <td className="py-2.5 pr-4">{r.reporter_name}</td>
                        <td className="py-2.5 pr-4">{r.location}</td>
                        <td className="py-2.5"><StatusBadge status={r.status} /></td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        )}

        {tab === 'claims' && (
          <div className="card-surface p-6 space-y-4">
            <h2 className="font-bold text-base">Disputed &amp; High-Value Claims Review</h2>
            <div className="space-y-4">
              {claims.map((c) => (
                <div key={c.id} className="p-4 rounded-2xl border border-slate-200 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <span className="font-mono text-xs text-slate-500">{c.claim_code}</span>
                      <h3 className="font-bold text-sm">
                        {c.lost_name} — Claimant: {c.claimant_name}
                      </h3>
                      <p className="text-xs text-slate-500">Verification Score: {Math.round(c.verification_score * 100)}%</p>
                    </div>
                    <StatusBadge status={c.status} />
                  </div>

                  <div className="grid sm:grid-cols-2 gap-3 text-xs bg-slate-50 p-3 rounded-xl">
                    <div>
                      <strong>Lost Private Clue:</strong> {c.private_ownership_clues || '—'}
                    </div>
                    <div>
                      <strong>Found Sensitive Detail:</strong> {c.private_sensitive_details || '—'}
                    </div>
                  </div>

                  {c.attempts.length > 0 && (
                    <div className="space-y-1.5 text-xs">
                      <p className="font-bold text-slate-700">Claimant Answers:</p>
                      {c.attempts.map((a, i) => (
                        <div key={i} className="p-2 rounded-lg bg-[#EEF0FF]/50 flex justify-between gap-3">
                          <span><strong>Q:</strong> {a.question_text} <br /><strong>A:</strong> {a.submitted_answer}</span>
                          <span className="font-bold text-[#4263EB] shrink-0">{Math.round(a.similarity_score * 100)}%</span>
                        </div>
                      ))}
                    </div>
                  )}

                  {['admin_review', 'verification_passed', 'verification_failed', 'pending_verification'].includes(c.status) && (
                    <div className="flex gap-2">
                      <button onClick={() => handleClaimDecision(c.id, 'approve')} className="btn-primary text-xs bg-[#20B486] hover:bg-emerald-700">
                        Approve Claim &amp; Stage Collection
                      </button>
                      <button onClick={() => handleClaimDecision(c.id, 'reject')} className="btn-outline text-xs text-rose-600">
                        Reject Claim
                      </button>
                    </div>
                  )}
                </div>
              ))}
              {claims.length === 0 && <p className="text-sm text-slate-500">No claims recorded yet.</p>}
            </div>
          </div>
        )}

        {tab === 'agents' && (
          <div className="grid lg:grid-cols-2 gap-6">
            <div className="card-surface p-6 space-y-4">
              <h2 className="font-bold text-base flex items-center gap-2">
                <Cpu className="w-5 h-5 text-[#4263EB]" /> Multi-Agent Task Execution Log
              </h2>
              <div className="space-y-2 max-h-96 overflow-y-auto text-xs">
                {agents.map((a) => (
                  <div key={a.id} className="p-3 rounded-xl bg-slate-50 border border-slate-200 flex items-center justify-between">
                    <div>
                      <p className="font-bold text-[#101B35]">{a.agent_name}</p>
                      <p className="text-slate-500">Trigger: {a.trigger_type}</p>
                    </div>
                    <div className="text-right">
                      <span className="font-bold text-[#20B486] uppercase">{a.status}</span>
                      <p className="text-slate-400">{a.duration_ms}ms</p>
                    </div>
                  </div>
                ))}
              </div>
            </div>

            <div className="card-surface p-6 space-y-4">
              <h2 className="font-bold text-base">System Audit Logs</h2>
              <div className="space-y-2 max-h-96 overflow-y-auto text-xs">
                {logs.map((l) => (
                  <div key={l.id} className="p-3 rounded-xl border border-slate-100 flex justify-between">
                    <div>
                      <p className="font-semibold capitalize">{l.action.replace(/_/g, ' ')}</p>
                      <p className="text-slate-500">{l.actor_email || 'System'} • {l.entity_type}</p>
                    </div>
                    <span className="text-slate-400">{new Date(l.created_at).toLocaleTimeString()}</span>
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}

        {tab === 'users' && (
          <div className="card-surface p-6 space-y-4">
            <h2 className="font-bold text-base">Registered Campus Users ({users.length})</h2>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="text-slate-500 border-b border-slate-200">
                  <tr>
                    <th className="py-2 pr-4">Name</th>
                    <th className="py-2 pr-4">Email</th>
                    <th className="py-2 pr-4">Role</th>
                    <th className="py-2 pr-4">Department</th>
                    <th className="py-2 pr-4">Status</th>
                    <th className="py-2">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {users.map((u) => (
                    <tr key={u.id}>
                      <td className="py-3 pr-4 font-semibold">{u.full_name}</td>
                      <td className="py-3 pr-4">{u.email}</td>
                      <td className="py-3 pr-4 uppercase font-bold">{u.role}</td>
                      <td className="py-3 pr-4">{u.department || '—'}</td>
                      <td className="py-3 pr-4">{u.is_active ? 'Active' : 'Suspended'}</td>
                      <td className="py-3">
                        <button onClick={() => toggleUserActive(u)} className="btn-outline text-xs py-1 px-2.5">
                          {u.is_active ? 'Deactivate' : 'Activate'}
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {tab === 'config' && (
          <div className="grid lg:grid-cols-2 gap-6">
            <form onSubmit={handleSaveWeights} className="card-surface p-6 space-y-4">
              <h2 className="font-bold text-base flex items-center gap-2">
                <Sliders className="w-5 h-5 text-[#4263EB]" /> Configurable Matching Engine Weights
              </h2>
              <p className="text-xs text-slate-500">Weights must sum to 1.00 (100%).</p>
              <div className="grid grid-cols-2 gap-3">
                {(Object.keys(weights) as Array<keyof MatchingWeights>).map((key) => (
                  <div key={key}>
                    <label className="block text-xs font-semibold capitalize mb-1">{key}</label>
                    <input
                      type="number"
                      step="0.05"
                      min="0"
                      max="1"
                      value={weights[key]}
                      onChange={(e) => setWeights({ ...weights, [key]: Number(e.target.value) })}
                      className="input-field"
                    />
                  </div>
                ))}
              </div>
              <button type="submit" className="btn-primary">
                <RefreshCw className="w-4 h-4" />
                Save Weights &amp; Re-Evaluate Matches
              </button>
            </form>

            <form onSubmit={handleAddCategory} className="card-surface p-6 space-y-4 h-fit">
              <h2 className="font-bold text-base">Manage Item Categories</h2>
              <div className="flex gap-2">
                <input
                  type="text"
                  value={newCategory}
                  onChange={(e) => setNewCategory(e.target.value)}
                  placeholder="New category name (e.g., Sports Gear)"
                  className="input-field"
                />
                <button type="submit" className="btn-primary shrink-0">
                  <Plus className="w-4 h-4" /> Add
                </button>
              </div>
            </form>
          </div>
        )}
      </div>
    </AppLayout>
  );
}
