import { useEffect, useState } from 'react';
import { ClipboardCheck, PackageCheck, MapPin, CheckCircle2, ShieldCheck } from 'lucide-react';
import { AppLayout } from '../components/Layout';
import { StatusBadge } from '../components/StatusBadge';
import { api } from '../lib/api';

interface StaffInventory {
  foundItems: Array<{
    id: string;
    report_code: string;
    item_name: string;
    category_name: string;
    found_location: string;
    possession_status: string;
    private_sensitive_details: string;
    status: string;
    finder_name: string;
    finder_email: string;
  }>;
  recoveries: Array<{
    id: string;
    claim_id: string;
    claim_code: string;
    lost_name: string;
    found_name: string;
    claimant_name: string;
    collection_location: string;
    collection_window: string;
    handover_code: string;
    staff_verified_possession: number;
    status: string;
  }>;
}

interface ClaimReviewItem {
  id: string;
  claim_code: string;
  status: string;
  verification_score: number;
  lost_name: string;
  found_name: string;
  claimant_name: string;
  private_ownership_clues: string;
  private_sensitive_details: string;
}

export default function StaffDashboardPage() {
  const [inventory, setInventory] = useState<StaffInventory>({ foundItems: [], recoveries: [] });
  const [claims, setClaims] = useState<ClaimReviewItem[]>([]);
  const [scheduleForm, setScheduleForm] = useState<Record<string, { loc: string; win: string }>>({});
  const [notice, setNotice] = useState('');

  const load = async () => {
    const [inv, clm] = await Promise.all([
      api.get<StaffInventory>('/api/staff/inventory'),
      api.get<{ claims: ClaimReviewItem[] }>('/api/admin/claims'),
    ]);
    setInventory(inv);
    setClaims(clm.claims);
  };

  useEffect(() => {
    load().catch(() => {});
  }, []);

  const updatePossession = async (foundId: string, possessionStatus: string) => {
    await api.post(`/api/staff/found/${foundId}/possession`, { possessionStatus });
    setNotice('Possession custody status updated.');
    await load();
  };

  const scheduleCollection = async (claimId: string) => {
    const f = scheduleForm[claimId] || {
      loc: 'Student Union Lost & Found Desk (Counter 2)',
      win: 'Mon–Fri, 09:00 AM – 05:30 PM',
    };
    await api.post(`/api/staff/claims/${claimId}/schedule-collection`, {
      collectionLocation: f.loc,
      collectionWindow: f.win,
    });
    setNotice('Collection arrangement scheduled and claimant notified.');
    await load();
  };

  const recoveryAction = async (recoveryId: string, action: 'verify_possession' | 'confirm_recovered' | 'close_case') => {
    await api.post(`/api/recovery/${recoveryId}/action`, { action });
    setNotice(`Recovery updated (${action.replace(/_/g, ' ')}).`);
    await load();
  };

  return (
    <AppLayout>
      <div className="space-y-6">
        <div>
          <h1 className="text-2xl font-extrabold text-[#101B35]">Security &amp; Lost &amp; Found Staff Desk</h1>
          <p className="text-sm text-slate-600 mt-1">
            Verify physical item custody, arrange campus collection desks, and authorize verified handovers.
          </p>
        </div>

        {notice && (
          <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-[#20B486] text-xs font-semibold">
            {notice}
          </div>
        )}

        {/* Pending Handovers & Collection Scheduling */}
        <div className="card-surface p-6 space-y-4">
          <h2 className="font-bold text-base flex items-center gap-2">
            <ClipboardCheck className="w-5 h-5 text-[#4263EB]" />
            Verified Claims &amp; Active Handovers
          </h2>

          <div className="space-y-4">
            {claims
              .filter((c) => ['verification_passed', 'admin_review', 'approved', 'awaiting_collection'].includes(c.status))
              .map((c) => {
                const rec = inventory.recoveries.find((r) => r.claim_id === c.id);
                const formVal = scheduleForm[c.id] || {
                  loc: rec?.collection_location || 'Student Union Lost & Found Desk',
                  win: rec?.collection_window || 'Mon–Fri, 09:00 AM – 05:30 PM',
                };
                return (
                  <div key={c.id} className="p-4 rounded-2xl border border-slate-200 bg-slate-50/70 space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <span className="font-mono text-xs text-slate-500">{c.claim_code}</span>
                        <h3 className="font-bold text-sm text-[#101B35]">
                          {c.lost_name} — Claimant: {c.claimant_name}
                        </h3>
                        <p className="text-xs text-slate-600">
                          AI Verification Score: <strong>{Math.round(c.verification_score * 100)}%</strong>
                        </p>
                      </div>
                      <StatusBadge status={c.status} />
                    </div>

                    <div className="grid sm:grid-cols-2 gap-3 text-xs bg-white p-3 rounded-xl border border-slate-200">
                      <div>
                        <span className="font-bold text-slate-500 block">Owner Private Clue</span>
                        <span>{c.private_ownership_clues || 'None recorded'}</span>
                      </div>
                      <div>
                        <span className="font-bold text-slate-500 block">Found Sensitive Detail</span>
                        <span>{c.private_sensitive_details || 'None recorded'}</span>
                      </div>
                    </div>

                    <div className="grid sm:grid-cols-3 gap-2">
                      <input
                        type="text"
                        value={formVal.loc}
                        onChange={(e) =>
                          setScheduleForm({ ...scheduleForm, [c.id]: { ...formVal, loc: e.target.value } })
                        }
                        placeholder="Collection desk location"
                        className="input-field text-xs"
                      />
                      <input
                        type="text"
                        value={formVal.win}
                        onChange={(e) =>
                          setScheduleForm({ ...scheduleForm, [c.id]: { ...formVal, win: e.target.value } })
                        }
                        placeholder="Collection time window"
                        className="input-field text-xs"
                      />
                      <button onClick={() => scheduleCollection(c.id)} className="btn-primary text-xs">
                        <MapPin className="w-3.5 h-3.5" />
                        {rec ? 'Update Collection Plan' : 'Schedule & Notify'}
                      </button>
                    </div>

                    {rec && (
                      <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-slate-200 text-xs">
                        <span>
                          Handover Code: <strong className="font-mono">{rec.handover_code}</strong> • Custody Verified:{' '}
                          <strong>{rec.staff_verified_possession ? 'Yes' : 'Pending'}</strong>
                        </span>
                        <div className="flex flex-wrap gap-2">
                          {!rec.staff_verified_possession && (
                            <button
                              onClick={() => recoveryAction(rec.id, 'verify_possession')}
                              className="btn-secondary text-xs py-1.5 px-3"
                            >
                              <ShieldCheck className="w-3.5 h-3.5" />
                              Verify Physical Possession
                            </button>
                          )}
                          {rec.status === 'awaiting_collection' && (
                            <button
                              onClick={() => recoveryAction(rec.id, 'confirm_recovered')}
                              className="btn-primary text-xs py-1.5 px-3 bg-[#20B486] hover:bg-emerald-700"
                            >
                              <CheckCircle2 className="w-3.5 h-3.5" />
                              Complete Handover
                            </button>
                          )}
                          {rec.status === 'item_recovered' && (
                            <button
                              onClick={() => recoveryAction(rec.id, 'close_case')}
                              className="btn-outline text-xs py-1.5 px-3"
                            >
                              Close Case
                            </button>
                          )}
                        </div>
                      </div>
                    )}
                  </div>
                );
              })}
            {claims.length === 0 && <p className="text-sm text-slate-500">No pending claims requiring staff desk action.</p>}
          </div>
        </div>

        {/* Found Item Inventory */}
        <div className="card-surface p-6 space-y-4">
          <h2 className="font-bold text-base flex items-center gap-2">
            <PackageCheck className="w-5 h-5 text-[#20B486]" />
            Found-Item Inventory ({inventory.foundItems.length})
          </h2>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="text-slate-500 border-b border-slate-200">
                <tr>
                  <th className="py-2.5 pr-4">Code</th>
                  <th className="py-2.5 pr-4">Item</th>
                  <th className="py-2.5 pr-4">Found Location</th>
                  <th className="py-2.5 pr-4">Sensitive Verification Detail</th>
                  <th className="py-2.5 pr-4">Custody</th>
                  <th className="py-2.5">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {inventory.foundItems.map((item) => (
                  <tr key={item.id}>
                    <td className="py-3 pr-4 font-mono text-slate-500">{item.report_code}</td>
                    <td className="py-3 pr-4 font-semibold text-[#101B35]">
                      {item.item_name}
                      <span className="block text-[11px] font-normal text-slate-500">{item.category_name}</span>
                    </td>
                    <td className="py-3 pr-4">{item.found_location}</td>
                    <td className="py-3 pr-4 max-w-xs text-slate-600">{item.private_sensitive_details || '—'}</td>
                    <td className="py-3 pr-4">
                      <select
                        value={item.possession_status}
                        onChange={(e) => updatePossession(item.id, e.target.value)}
                        className="rounded-lg border border-slate-200 px-2 py-1 text-xs bg-white"
                      >
                        <option value="with_finder">With Finder</option>
                        <option value="lost_and_found_desk">Lost &amp; Found Desk</option>
                        <option value="turned_in_security">Security Office</option>
                      </select>
                    </td>
                    <td className="py-3">
                      <StatusBadge status={item.status} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </AppLayout>
  );
}
