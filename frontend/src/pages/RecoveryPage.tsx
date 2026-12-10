import { useEffect, useState } from 'react';
import { Truck, MapPin, Clock, Key, CheckCircle2, AlertTriangle } from 'lucide-react';
import { AppLayout } from '../components/Layout';
import { RecoveryTimeline, StatusBadge } from '../components/StatusBadge';
import { api } from '../lib/api';

interface RecoveryRecord {
  id: string;
  claim_id: string;
  claim_code: string;
  lost_code: string;
  lost_name: string;
  found_code: string;
  found_name: string;
  collection_location: string;
  collection_window: string;
  handover_code: string;
  staff_verified_possession: number;
  claimant_confirmed: number;
  finder_confirmed: number;
  status: string;
  recovered_at: string | null;
}

export default function RecoveryPage() {
  const [records, setRecords] = useState<RecoveryRecord[]>([]);
  const [codeInputs, setCodeInputs] = useState<Record<string, string>>({});
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');

  const load = async () => {
    const res = await api.get<{ records: RecoveryRecord[] }>('/api/recovery');
    setRecords(res.records);
  };

  useEffect(() => {
    load().catch(() => {});
  }, []);

  const handleConfirm = async (rec: RecoveryRecord) => {
    setError('');
    setMessage('');
    try {
      await api.post(`/api/recovery/${rec.id}/action`, {
        action: 'confirm_recovered',
        handoverCode: codeInputs[rec.id] || rec.handover_code,
      });
      setMessage(`Recovery confirmed for "${rec.lost_name}".`);
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Confirmation failed');
    }
  };

  const handleEscalate = async (rec: RecoveryRecord) => {
    setError('');
    await api.post(`/api/recovery/${rec.id}/action`, { action: 'escalate_dispute' });
    setMessage('Case escalated to campus administration.');
    await load();
  };

  return (
    <AppLayout>
      <div className="space-y-6">
        <div>
          <h1 className="text-2xl font-extrabold text-[#101B35]">Recovery Tracking</h1>
          <p className="text-sm text-slate-600 mt-1">
            Follow your verified recovery progress, collection location, and confirm safe handover.
          </p>
        </div>

        {error && <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs">{error}</div>}
        {message && <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-[#20B486] text-xs font-semibold">{message}</div>}

        {records.length === 0 ? (
          <div className="card-surface p-12 text-center space-y-2">
            <Truck className="w-10 h-10 text-slate-300 mx-auto" />
            <h2 className="font-bold text-lg">No active recovery handovers</h2>
            <p className="text-sm text-slate-500">
              Once a match passes ownership verification and staff authorization, collection instructions appear here.
            </p>
          </div>
        ) : (
          <div className="space-y-6">
            {records.map((rec) => (
              <div key={rec.id} className="card-surface p-6 space-y-6">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <p className="text-xs font-mono text-slate-500">{rec.claim_code} • {rec.lost_code}</p>
                    <h2 className="text-xl font-bold text-[#101B35]">{rec.lost_name}</h2>
                  </div>
                  <StatusBadge status={rec.status} />
                </div>

                <RecoveryTimeline currentStatus={rec.status} />

                <div className="grid md:grid-cols-3 gap-4 text-xs">
                  <div className="p-4 rounded-2xl bg-[#EEF0FF]/60 border border-[#DCE1FF] space-y-1">
                    <span className="font-bold text-[#4263EB] inline-flex items-center gap-1.5">
                      <MapPin className="w-3.5 h-3.5" /> Collection Desk
                    </span>
                    <p className="font-semibold text-[#101B35]">{rec.collection_location}</p>
                  </div>
                  <div className="p-4 rounded-2xl bg-slate-50 border border-slate-200 space-y-1">
                    <span className="font-bold text-slate-700 inline-flex items-center gap-1.5">
                      <Clock className="w-3.5 h-3.5" /> Collection Window
                    </span>
                    <p className="text-slate-700">{rec.collection_window}</p>
                  </div>
                  <div className="p-4 rounded-2xl bg-emerald-50/70 border border-emerald-200 space-y-1">
                    <span className="font-bold text-[#20B486] inline-flex items-center gap-1.5">
                      <Key className="w-3.5 h-3.5" /> Handover Code
                    </span>
                    <p className="font-mono text-base font-extrabold text-[#101B35]">{rec.handover_code}</p>
                  </div>
                </div>

                {rec.status === 'awaiting_collection' && (
                  <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3 pt-2 border-t border-slate-100">
                    <div className="flex items-center gap-2 flex-1 max-w-sm">
                      <input
                        type="text"
                        value={codeInputs[rec.id] ?? rec.handover_code}
                        onChange={(e) => setCodeInputs({ ...codeInputs, [rec.id]: e.target.value })}
                        placeholder="Enter handover code"
                        className="input-field font-mono text-xs"
                      />
                      <button onClick={() => handleConfirm(rec)} className="btn-primary shrink-0">
                        <CheckCircle2 className="w-4 h-4" />
                        Confirm Recovered
                      </button>
                    </div>
                    <button onClick={() => handleEscalate(rec)} className="btn-outline text-xs text-amber-700">
                      <AlertTriangle className="w-3.5 h-3.5" />
                      Report Issue / Escalate
                    </button>
                  </div>
                )}
              </div>
            ))}
          </div>
        )}
      </div>
    </AppLayout>
  );
}
