import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  SearchX,
  PackageCheck,
  GitCompareArrows,
  Clock,
  CheckCircle2,
  Bell,
  ArrowRight,
  Activity,
} from 'lucide-react';
import { AppLayout } from '../components/Layout';
import { useAuth } from '../context/AuthContext';
import { api } from '../lib/api';

interface DashboardSummary {
  stats: {
    totalLost: number;
    totalFound: number;
    potentialMatches: number;
    pendingClaims: number;
    recoveredItems: number;
  };
  recentRecovered: Array<{
    report_code: string;
    item_name: string;
    category_name: string;
    recovered_at: string;
  }>;
  recentActivity: Array<{
    id: string;
    action: string;
    entity_type: string;
    created_at: string;
  }>;
  notifications: Array<{
    id: string;
    title: string;
    message: string;
    is_read: number;
    created_at: string;
  }>;
}

export default function DashboardPage() {
  const { user } = useAuth();
  const [data, setData] = useState<DashboardSummary | null>(null);

  useEffect(() => {
    api.get<DashboardSummary>('/api/reports/dashboard-summary').then(setData).catch(() => {});
  }, []);

  const stats = data?.stats || {
    totalLost: 0,
    totalFound: 0,
    potentialMatches: 0,
    pendingClaims: 0,
    recoveredItems: 0,
  };

  return (
    <AppLayout>
      <div className="space-y-6">
        {/* Welcome Header */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <h1 className="text-2xl font-extrabold text-[#101B35]">
              Welcome back, {user?.fullName.split(' ')[0]}
            </h1>
            <p className="text-sm text-slate-600 mt-0.5">
              Monitor your reports, AI-discovered matches, and recovery status in real time.
            </p>
          </div>
          <div className="flex flex-wrap gap-3">
            <Link to="/report-lost" className="btn-primary">
              <SearchX className="w-4 h-4" />
              Report Lost Item
            </Link>
            <Link to="/report-found" className="btn-secondary">
              <PackageCheck className="w-4 h-4" />
              Report Found Item
            </Link>
          </div>
        </div>

        {/* KPI Cards */}
        <div className="grid grid-cols-2 lg:grid-cols-5 gap-4">
          {[
            { label: 'My Lost Reports', value: stats.totalLost, icon: SearchX, color: 'text-rose-600 bg-rose-50' },
            { label: 'My Found Reports', value: stats.totalFound, icon: PackageCheck, color: 'text-[#4263EB] bg-[#EEF0FF]' },
            { label: 'Potential Matches', value: stats.potentialMatches, icon: GitCompareArrows, color: 'text-blue-600 bg-blue-50' },
            { label: 'Pending Claims', value: stats.pendingClaims, icon: Clock, color: 'text-amber-600 bg-amber-50' },
            { label: 'Recovered Items', value: stats.recoveredItems, icon: CheckCircle2, color: 'text-[#20B486] bg-emerald-50' },
          ].map((card) => {
            const Icon = card.icon;
            return (
              <div key={card.label} className="card-surface p-5 space-y-3">
                <div className={`w-10 h-10 rounded-xl flex items-center justify-center ${card.color}`}>
                  <Icon className="w-5 h-5" />
                </div>
                <div>
                  <p className="text-2xl font-extrabold text-[#101B35]">{card.value}</p>
                  <p className="text-xs font-medium text-slate-500">{card.label}</p>
                </div>
              </div>
            );
          })}
        </div>

        <div className="grid lg:grid-cols-12 gap-6">
          {/* Notifications Preview */}
          <div className="lg:col-span-7 card-surface p-6 space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="font-bold text-base flex items-center gap-2">
                <Bell className="w-4 h-4 text-[#4263EB]" />
                Latest AI Alerts &amp; Notifications
              </h2>
              <Link to="/notifications" className="text-xs font-semibold text-[#4263EB] hover:underline flex items-center gap-1">
                View all <ArrowRight className="w-3.5 h-3.5" />
              </Link>
            </div>
            {data?.notifications.length ? (
              <div className="space-y-3">
                {data.notifications.map((n) => (
                  <div
                    key={n.id}
                    className={`p-3.5 rounded-xl border ${
                      n.is_read ? 'bg-white border-slate-200' : 'bg-[#EEF0FF]/60 border-[#DCE1FF]'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <p className="text-sm font-semibold text-[#101B35]">{n.title}</p>
                      <span className="text-[11px] text-slate-400">{new Date(n.created_at).toLocaleDateString()}</span>
                    </div>
                    <p className="text-xs text-slate-600 mt-1">{n.message}</p>
                  </div>
                ))}
              </div>
            ) : (
              <p className="text-sm text-slate-500 py-6 text-center">No notifications yet.</p>
            )}
          </div>

          {/* Right Column: Recent Activity & Recovered */}
          <div className="lg:col-span-5 space-y-6">
            <div className="card-surface p-6 space-y-4">
              <h2 className="font-bold text-base flex items-center gap-2">
                <Activity className="w-4 h-4 text-[#4263EB]" />
                Recent Account Activity
              </h2>
              {data?.recentActivity.length ? (
                <div className="space-y-2.5">
                  {data.recentActivity.map((act) => (
                    <div key={act.id} className="flex items-center justify-between text-xs py-1.5 border-b border-slate-100 last:border-0">
                      <span className="font-medium text-slate-700 capitalize">{act.action.replace(/_/g, ' ')}</span>
                      <span className="text-slate-400">{new Date(act.created_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</span>
                    </div>
                  ))}
                </div>
              ) : (
                <p className="text-xs text-slate-500">No recent activity recorded.</p>
              )}
            </div>

            <div className="card-surface p-6 space-y-4">
              <h2 className="font-bold text-base flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4 text-[#20B486]" />
                Recently Recovered on Campus
              </h2>
              {data?.recentRecovered.length ? (
                <div className="space-y-2.5">
                  {data.recentRecovered.map((rec) => (
                    <div key={rec.report_code} className="flex items-center justify-between text-xs p-2.5 rounded-xl bg-emerald-50/60">
                      <div>
                        <p className="font-semibold text-[#101B35]">{rec.item_name}</p>
                        <p className="text-slate-500">{rec.category_name}</p>
                      </div>
                      <span className="font-mono text-[11px] text-[#20B486] font-semibold">{rec.report_code}</span>
                    </div>
                  ))}
                </div>
              ) : (
                <p className="text-xs text-slate-500">Recovered items will appear here once handovers complete.</p>
              )}
            </div>
          </div>
        </div>
      </div>
    </AppLayout>
  );
}
