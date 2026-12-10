import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Search, Sparkles, MapPin, Calendar, Cpu } from 'lucide-react';
import { AppLayout } from '../components/Layout';
import { StatusBadge } from '../components/StatusBadge';
import { api, getAuthorizedImageUrl } from '../lib/api';

interface ReportRecord {
  id: string;
  report_code: string;
  reportType: 'lost' | 'found';
  item_name: string;
  category_name: string;
  public_description: string;
  last_seen_location?: string;
  found_location?: string;
  lost_at?: string;
  found_at?: string;
  status: string;
  aiStructuredData: {
    colors?: string[];
    brandsOrModels?: string[];
    campusZone?: string;
    missingInformation?: string[];
  } | null;
  images: Array<{
    id: string;
    url: string;
    analysis?: {
      mode: string;
      detectedObject: string;
      primaryColor: string;
      shape: string;
      generatedDescription: string;
    } | null;
  }>;
}

export default function MyReportsPage() {
  const [lost, setLost] = useState<ReportRecord[]>([]);
  const [found, setFound] = useState<ReportRecord[]>([]);
  const [typeFilter, setTypeFilter] = useState<'all' | 'lost' | 'found'>('all');
  const [search, setSearch] = useState('');
  const [traceData, setTraceData] = useState<{
    reportId: string;
    tasks: Array<{ id: string; agent_name: string; status: string; duration_ms: number }>;
  } | null>(null);

  useEffect(() => {
    api.get<{ lost: ReportRecord[]; found: ReportRecord[] }>('/api/reports/my').then((res) => {
      setLost(res.lost);
      setFound(res.found);
    });
  }, []);

  const combined = [...lost, ...found].filter((item) => {
    if (typeFilter !== 'all' && item.reportType !== typeFilter) return false;
    if (
      search.trim() &&
      !`${item.item_name} ${item.report_code} ${item.category_name}`.toLowerCase().includes(search.toLowerCase())
    ) {
      return false;
    }
    return true;
  });

  const viewAgentTrace = async (item: ReportRecord) => {
    if (traceData?.reportId === item.id) {
      setTraceData(null);
      return;
    }
    const res = await api.get<{
      agentTasks: Array<{ id: string; agent_name: string; status: string; duration_ms: number }>;
    }>(`/api/reports/${item.reportType}/${item.id}`);
    setTraceData({ reportId: item.id, tasks: res.agentTasks });
  };

  return (
    <AppLayout>
      <div className="space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <h1 className="text-2xl font-extrabold text-[#101B35]">My Reports</h1>
            <p className="text-sm text-slate-600 mt-1">
              Track all lost and found submissions, AI vision tags, and multi-agent processing traces.
            </p>
          </div>
          <div className="flex gap-2">
            <Link to="/report-lost" className="btn-primary text-xs">+ Lost Item</Link>
            <Link to="/report-found" className="btn-secondary text-xs">+ Found Item</Link>
          </div>
        </div>

        {/* Filters */}
        <div className="card-surface p-4 flex flex-col sm:flex-row gap-3 items-stretch sm:items-center justify-between">
          <div className="relative flex-1 max-w-sm">
            <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-3" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search by item name, code, or category..."
              className="input-field pl-10"
            />
          </div>
          <div className="flex gap-2">
            {(['all', 'lost', 'found'] as const).map((t) => (
              <button
                key={t}
                onClick={() => setTypeFilter(t)}
                className={`px-3.5 py-2 rounded-xl text-xs font-semibold capitalize ${
                  typeFilter === t ? 'bg-[#4263EB] text-white' : 'bg-slate-100 text-slate-600'
                }`}
              >
                {t}
              </button>
            ))}
          </div>
        </div>

        {/* Report Cards */}
        <div className="grid gap-4">
          {combined.map((item) => {
            const img = item.images[0];
            const loc = item.reportType === 'lost' ? item.last_seen_location : item.found_location;
            const dt = item.reportType === 'lost' ? item.lost_at : item.found_at;
            return (
              <div key={item.id} className="card-surface p-5 space-y-4">
                <div className="flex flex-col sm:flex-row gap-4 justify-between">
                  <div className="flex gap-4">
                    {img ? (
                      <img
                        src={getAuthorizedImageUrl(img.url)}
                        alt={item.item_name}
                        className="w-20 h-20 rounded-xl object-cover border border-slate-200 shrink-0"
                      />
                    ) : (
                      <div className="w-20 h-20 rounded-xl bg-slate-100 flex items-center justify-center text-xs text-slate-400 shrink-0">
                        No Image
                      </div>
                    )}
                    <div className="space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span
                          className={`text-[10px] font-bold uppercase px-2 py-0.5 rounded-full ${
                            item.reportType === 'lost'
                              ? 'bg-rose-50 text-rose-700'
                              : 'bg-emerald-50 text-[#20B486]'
                          }`}
                        >
                          {item.reportType}
                        </span>
                        <span className="font-mono text-xs text-slate-500">{item.report_code}</span>
                        <span className="text-xs text-slate-400">• {item.category_name}</span>
                      </div>
                      <h3 className="font-bold text-base text-[#101B35]">{item.item_name}</h3>
                      <p className="text-xs text-slate-600">{item.public_description}</p>
                      <div className="flex flex-wrap gap-4 pt-1 text-xs text-slate-500">
                        <span className="inline-flex items-center gap-1"><MapPin className="w-3.5 h-3.5" /> {loc}</span>
                        {dt && <span className="inline-flex items-center gap-1"><Calendar className="w-3.5 h-3.5" /> {new Date(dt).toLocaleString()}</span>}
                      </div>
                    </div>
                  </div>
                  <div className="flex sm:flex-col items-start sm:items-end justify-between gap-2 shrink-0">
                    <StatusBadge status={item.status} />
                    <button onClick={() => viewAgentTrace(item)} className="btn-outline text-xs">
                      <Cpu className="w-3.5 h-3.5 text-[#4263EB]" />
                      Agent Trace
                    </button>
                  </div>
                </div>

                {img?.analysis && (
                  <div className="p-3 rounded-xl bg-[#EEF0FF]/60 border border-[#DCE1FF] text-xs flex flex-wrap items-center justify-between gap-2">
                    <span className="inline-flex items-center gap-1.5 font-medium text-[#101B35]">
                      <Sparkles className="w-3.5 h-3.5 text-[#4263EB]" />
                      Vision AI: {img.analysis.detectedObject} • {img.analysis.primaryColor} • {img.analysis.shape}
                    </span>
                    <span className="text-[11px] font-semibold text-[#4263EB]">{img.analysis.mode}</span>
                  </div>
                )}

                {traceData?.reportId === item.id && (
                  <div className="p-4 rounded-xl bg-[#101B35] text-white text-xs space-y-2">
                    <p className="font-bold text-[#EEF0FF]">Multi-Agent Execution Log</p>
                    <div className="grid sm:grid-cols-3 gap-2">
                      {traceData.tasks.map((t) => (
                        <div key={t.id} className="p-2.5 rounded-lg bg-white/5 border border-white/10 flex justify-between">
                          <span className="font-semibold">{t.agent_name}</span>
                          <span className="text-[#20B486]">{t.status} ({t.duration_ms}ms)</span>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            );
          })}
          {combined.length === 0 && (
            <div className="card-surface p-10 text-center text-sm text-slate-500">
              No reports match your current filter.
            </div>
          )}
        </div>
      </div>
    </AppLayout>
  );
}
