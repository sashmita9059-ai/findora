import React, { useState } from 'react';
import { Link, NavLink, useNavigate } from 'react-router-dom';
import {
  Sparkles,
  LayoutDashboard,
  SearchX,
  PackageCheck,
  GitCompareArrows,
  FileText,
  Bell,
  Truck,
  ShieldAlert,
  ClipboardCheck,
  UserCircle,
  LogOut,
  Menu,
  X,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';

export function BrandLogo({ dark = false }: { dark?: boolean }) {
  return (
    <Link to="/" className="inline-flex items-center gap-2.5 group">
      <div className="w-9 h-9 rounded-xl bg-[#4263EB] flex items-center justify-center shadow-sm group-hover:bg-[#3551D1] transition-colors">
        <Sparkles className="w-5 h-5 text-white" />
      </div>
      <div className="flex flex-col leading-none">
        <span className={`font-extrabold text-base tracking-tight ${dark ? 'text-white' : 'text-[#101B35]'}`}>
          FINDORA <span className="text-[#4263EB]">AI</span>
        </span>
        <span className={`text-[10px] font-medium ${dark ? 'text-slate-300' : 'text-slate-500'}`}>
          Intelligent Recovery
        </span>
      </div>
    </Link>
  );
}

export function AppLayout({ children }: { children: React.ReactNode }) {
  const { user, logout, unreadNotifications } = useAuth();
  const navigate = useNavigate();
  const [mobileOpen, setMobileOpen] = useState(false);

  const handleLogout = async () => {
    await logout();
    navigate('/login');
  };

  const navItems = [
    { to: '/dashboard', label: 'Dashboard', icon: LayoutDashboard },
    { to: '/report-lost', label: 'Report Lost', icon: SearchX },
    { to: '/report-found', label: 'Report Found', icon: PackageCheck },
    { to: '/matches', label: 'AI Matches', icon: GitCompareArrows },
    { to: '/my-reports', label: 'My Reports', icon: FileText },
    { to: '/recovery', label: 'Recovery', icon: Truck },
    { to: '/notifications', label: 'Notifications', icon: Bell, badge: unreadNotifications },
  ];

  if (user?.role === 'staff' || user?.role === 'admin') {
    navItems.push({ to: '/staff', label: 'Staff Desk', icon: ClipboardCheck });
  }
  if (user?.role === 'admin') {
    navItems.push({ to: '/admin', label: 'Admin Console', icon: ShieldAlert });
  }

  return (
    <div className="min-h-screen bg-[#F7F8FC] flex flex-col lg:flex-row">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:flex lg:flex-col lg:w-64 bg-[#101B35] text-white shrink-0">
        <div className="p-6 border-b border-white/10">
          <BrandLogo dark />
        </div>

        <nav className="flex-1 p-4 space-y-1 overflow-y-auto">
          {navItems.map((item) => {
            const Icon = item.icon;
            return (
              <NavLink
                key={item.to}
                to={item.to}
                className={({ isActive }) =>
                  `flex items-center justify-between px-3.5 py-2.5 rounded-xl text-sm font-medium transition-colors ${
                    isActive
                      ? 'bg-[#4263EB] text-white'
                      : 'text-slate-300 hover:bg-white/10 hover:text-white'
                  }`
                }
              >
                <span className="flex items-center gap-3">
                  <Icon className="w-4 h-4" />
                  {item.label}
                </span>
                {item.badge && item.badge > 0 ? (
                  <span className="px-2 py-0.5 text-[11px] font-bold rounded-full bg-[#20B486] text-white">
                    {item.badge}
                  </span>
                ) : null}
              </NavLink>
            );
          })}
        </nav>

        <div className="p-4 border-t border-white/10 space-y-2">
          <Link
            to="/profile"
            className="flex items-center gap-3 px-3 py-2 rounded-xl hover:bg-white/10 transition"
          >
            <UserCircle className="w-8 h-8 text-[#EEF0FF] shrink-0" />
            <div className="min-w-0">
              <p className="text-sm font-semibold truncate text-white">{user?.fullName}</p>
              <p className="text-[11px] text-slate-400 uppercase tracking-wider">{user?.role}</p>
            </div>
          </Link>
          <button
            onClick={handleLogout}
            className="w-full flex items-center gap-2.5 px-3.5 py-2 rounded-xl text-xs font-medium text-slate-300 hover:bg-white/10 hover:text-white transition"
          >
            <LogOut className="w-4 h-4" />
            Sign Out
          </button>
        </div>
      </aside>

      {/* Mobile Header */}
      <header className="lg:hidden bg-[#101B35] text-white px-4 py-3 flex items-center justify-between sticky top-0 z-40">
        <BrandLogo dark />
        <div className="flex items-center gap-3">
          <Link to="/notifications" className="relative p-2 rounded-lg hover:bg-white/10">
            <Bell className="w-5 h-5" />
            {unreadNotifications > 0 && (
              <span className="absolute -top-0.5 -right-0.5 w-4 h-4 rounded-full bg-[#20B486] text-[10px] font-bold flex items-center justify-center">
                {unreadNotifications}
              </span>
            )}
          </Link>
          <button
            onClick={() => setMobileOpen((v) => !v)}
            className="p-2 rounded-lg hover:bg-white/10"
            aria-label="Toggle Menu"
          >
            {mobileOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
          </button>
        </div>
      </header>

      {/* Mobile Drawer */}
      {mobileOpen && (
        <div className="lg:hidden bg-[#101B35] text-white px-4 pb-4 space-y-1 border-b border-white/10">
          {navItems.map((item) => {
            const Icon = item.icon;
            return (
              <NavLink
                key={item.to}
                to={item.to}
                onClick={() => setMobileOpen(false)}
                className={({ isActive }) =>
                  `flex items-center justify-between px-3 py-2.5 rounded-xl text-sm font-medium ${
                    isActive ? 'bg-[#4263EB] text-white' : 'text-slate-300 hover:bg-white/10'
                  }`
                }
              >
                <span className="flex items-center gap-3">
                  <Icon className="w-4 h-4" />
                  {item.label}
                </span>
                {item.badge && item.badge > 0 ? (
                  <span className="px-2 py-0.5 text-[11px] font-bold rounded-full bg-[#20B486]">
                    {item.badge}
                  </span>
                ) : null}
              </NavLink>
            );
          })}
          <Link
            to="/profile"
            onClick={() => setMobileOpen(false)}
            className="flex items-center gap-3 px-3 py-2.5 rounded-xl text-sm text-slate-300 hover:bg-white/10"
          >
            <UserCircle className="w-4 h-4" />
            Profile ({user?.fullName})
          </Link>
          <button
            onClick={handleLogout}
            className="w-full flex items-center gap-3 px-3 py-2.5 rounded-xl text-sm text-rose-300 hover:bg-white/10"
          >
            <LogOut className="w-4 h-4" />
            Sign Out
          </button>
        </div>
      )}

      {/* Main Content */}
      <main className="flex-1 min-w-0 p-4 sm:p-6 lg:p-8 max-w-7xl w-full mx-auto">{children}</main>
    </div>
  );
}
