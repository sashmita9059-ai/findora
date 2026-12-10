import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Bell, CheckCheck, Sparkles, ArrowRight } from 'lucide-react';
import { AppLayout } from '../components/Layout';
import { api } from '../lib/api';
import { useAuth } from '../context/AuthContext';

interface NotificationItem {
  id: string;
  type: string;
  title: string;
  message: string;
  related_match_id: string | null;
  related_claim_id: string | null;
  is_read: number;
  created_at: string;
}

export default function NotificationsPage() {
  const { refreshNotificationsCount } = useAuth();
  const [notifications, setNotifications] = useState<NotificationItem[]>([]);

  const load = async () => {
    const res = await api.get<{ notifications: NotificationItem[] }>('/api/notifications');
    setNotifications(res.notifications);
    await refreshNotificationsCount();
  };

  useEffect(() => {
    load().catch(() => {});
  }, []);

  const markRead = async (id: string) => {
    await api.patch(`/api/notifications/${id}/read`);
    await load();
  };

  const markAllRead = async () => {
    await api.post('/api/notifications/read-all');
    await load();
  };

  return (
    <AppLayout>
      <div className="max-w-3xl mx-auto space-y-6">
        <div className="flex items-center justify-between gap-4">
          <div>
            <h1 className="text-2xl font-extrabold text-[#101B35]">Notification Centre</h1>
            <p className="text-sm text-slate-600 mt-1">
              Real-time alerts from the Notification Agent for matches, verifications, and pickups.
            </p>
          </div>
          {notifications.some((n) => n.is_read === 0) && (
            <button onClick={markAllRead} className="btn-secondary text-xs">
              <CheckCheck className="w-4 h-4" />
              Mark All Read
            </button>
          )}
        </div>

        <div className="space-y-3">
          {notifications.map((n) => (
            <div
              key={n.id}
              className={`card-surface p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4 ${
                n.is_read === 0 ? 'border-[#4263EB]/40 bg-[#EEF0FF]/40' : ''
              }`}
            >
              <div className="space-y-1">
                <div className="flex items-center gap-2">
                  <Sparkles className="w-4 h-4 text-[#4263EB]" />
                  <h3 className="font-bold text-sm text-[#101B35]">{n.title}</h3>
                  {n.is_read === 0 && (
                    <span className="px-2 py-0.5 rounded-full bg-[#4263EB] text-white text-[10px] font-bold">
                      NEW
                    </span>
                  )}
                </div>
                <p className="text-xs text-slate-600 leading-relaxed">{n.message}</p>
                <p className="text-[11px] text-slate-400">{new Date(n.created_at).toLocaleString()}</p>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                {n.related_claim_id ? (
                  <Link to={`/verify/${n.related_claim_id}`} className="btn-primary text-xs">
                    Open Claim <ArrowRight className="w-3.5 h-3.5" />
                  </Link>
                ) : n.related_match_id ? (
                  <Link to="/matches" className="btn-primary text-xs">
                    View Match <ArrowRight className="w-3.5 h-3.5" />
                  </Link>
                ) : null}
                {n.is_read === 0 && (
                  <button onClick={() => markRead(n.id)} className="btn-outline text-xs">
                    Mark Read
                  </button>
                )}
              </div>
            </div>
          ))}

          {notifications.length === 0 && (
            <div className="card-surface p-12 text-center space-y-2">
              <Bell className="w-9 h-9 text-slate-300 mx-auto" />
              <p className="text-sm text-slate-500">You are all caught up.</p>
            </div>
          )}
        </div>
      </div>
    </AppLayout>
  );
}
