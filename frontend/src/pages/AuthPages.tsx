import React, { useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { Lock, Mail, User, ShieldCheck, KeyRound, CheckCircle2 } from 'lucide-react';
import { BrandLogo, AppLayout } from '../components/Layout';
import { useAuth } from '../context/AuthContext';
import { api } from '../lib/api';

export function LoginPage() {
  const { login } = useAuth();
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      const loggedUser = await login(email, password);
      const redirect = params.get('redirect');
      if (redirect) {
        navigate(redirect);
      } else if (loggedUser.role === 'admin') {
        navigate('/admin');
      } else if (loggedUser.role === 'staff') {
        navigate('/staff');
      } else {
        navigate('/dashboard');
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Login failed');
    } finally {
      setLoading(false);
    }
  };

  const quickFill = (demoEmail: string) => {
    setEmail(demoEmail);
    setPassword('Password123!');
  };

  return (
    <div className="min-h-screen bg-[#F7F8FC] flex flex-col justify-center py-12 px-4 sm:px-6">
      <div className="max-w-md w-full mx-auto space-y-6">
        <div className="text-center">
          <div className="inline-block mb-4">
            <BrandLogo />
          </div>
          <h1 className="text-2xl font-extrabold text-[#101B35]">Welcome back to FINDORA AI</h1>
          <p className="text-sm text-slate-600 mt-1">Sign in to track reports, AI matches, and item recovery.</p>
        </div>

        <form onSubmit={handleSubmit} className="card-surface p-6 sm:p-8 space-y-4">
          {error && (
            <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs font-medium">
              {error}
            </div>
          )}

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1.5">Email Address</label>
            <div className="relative">
              <Mail className="w-4 h-4 text-slate-400 absolute left-3.5 top-3" />
              <input
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="you@university.edu"
                className="input-field pl-10"
              />
            </div>
          </div>

          <div>
            <div className="flex items-center justify-between mb-1.5">
              <label className="block text-xs font-semibold text-slate-700">Password</label>
              <Link to="/forgot-password" className="text-xs font-semibold text-[#4263EB] hover:underline">
                Forgot password?
              </Link>
            </div>
            <div className="relative">
              <Lock className="w-4 h-4 text-slate-400 absolute left-3.5 top-3" />
              <input
                type="password"
                required
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="••••••••"
                className="input-field pl-10"
              />
            </div>
          </div>

          <button type="submit" disabled={loading} className="btn-primary w-full py-3">
            {loading ? 'Signing in...' : 'Sign In'}
          </button>

          <p className="text-center text-xs text-slate-600 pt-1">
            New to campus Lost &amp; Found?{' '}
            <Link to="/signup" className="text-[#4263EB] font-semibold hover:underline">
              Create an account
            </Link>
          </p>
        </form>

        {/* Demo role quick-fill panel */}
        <div className="card-surface p-4 space-y-2.5 bg-[#EEF0FF]/60 border-[#DCE1FF]">
          <p className="text-xs font-bold text-[#101B35]">Campus Role Quick-Fill (Password: Password123!)</p>
          <div className="grid grid-cols-2 gap-2">
            {[
              { label: 'Student (Aarav)', email: 'student@university.edu' },
              { label: 'Finder (Maya)', email: 'maya@university.edu' },
              { label: 'Security Staff', email: 'staff@university.edu' },
              { label: 'Administrator', email: 'admin@university.edu' },
            ].map((acct) => (
              <button
                key={acct.email}
                type="button"
                onClick={() => quickFill(acct.email)}
                className="text-left px-3 py-2 rounded-xl bg-white border border-slate-200 hover:border-[#4263EB] text-xs font-medium transition"
              >
                <span className="block font-semibold text-[#101B35]">{acct.label}</span>
                <span className="text-[11px] text-slate-500 truncate block">{acct.email}</span>
              </button>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}

export function SignupPage() {
  const { register } = useAuth();
  const navigate = useNavigate();
  const [form, setForm] = useState({
    fullName: '',
    email: '',
    password: '',
    campusId: '',
    department: '',
    campusZone: 'Main Library',
  });
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      await register(form);
      navigate('/dashboard');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Registration failed');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#F7F8FC] flex flex-col justify-center py-12 px-4 sm:px-6">
      <div className="max-w-lg w-full mx-auto space-y-6">
        <div className="text-center">
          <div className="inline-block mb-4">
            <BrandLogo />
          </div>
          <h1 className="text-2xl font-extrabold text-[#101B35]">Create your FINDORA AI account</h1>
          <p className="text-sm text-slate-600 mt-1">
            Use your institutional email (.edu) for instant campus verification.
          </p>
        </div>

        <form onSubmit={handleSubmit} className="card-surface p-6 sm:p-8 space-y-4">
          {error && (
            <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs font-medium">
              {error}
            </div>
          )}

          <div className="grid sm:grid-cols-2 gap-4">
            <div className="sm:col-span-2">
              <label className="block text-xs font-semibold text-slate-700 mb-1.5">Full Name *</label>
              <div className="relative">
                <User className="w-4 h-4 text-slate-400 absolute left-3.5 top-3" />
                <input
                  type="text"
                  required
                  value={form.fullName}
                  onChange={(e) => setForm({ ...form, fullName: e.target.value })}
                  placeholder="Alex Rivera"
                  className="input-field pl-10"
                />
              </div>
            </div>

            <div className="sm:col-span-2">
              <label className="block text-xs font-semibold text-slate-700 mb-1.5">Email Address *</label>
              <input
                type="email"
                required
                value={form.email}
                onChange={(e) => setForm({ ...form, email: e.target.value })}
                placeholder="alex.rivera@university.edu"
                className="input-field"
              />
            </div>

            <div className="sm:col-span-2">
              <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                Password * (min 8 characters)
              </label>
              <input
                type="password"
                required
                minLength={8}
                value={form.password}
                onChange={(e) => setForm({ ...form, password: e.target.value })}
                placeholder="Create a strong password"
                className="input-field"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1.5">Student / Staff ID</label>
              <input
                type="text"
                value={form.campusId}
                onChange={(e) => setForm({ ...form, campusId: e.target.value })}
                placeholder="STU-2026-0412"
                className="input-field"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1.5">Department</label>
              <input
                type="text"
                value={form.department}
                onChange={(e) => setForm({ ...form, department: e.target.value })}
                placeholder="Computer Science"
                className="input-field"
              />
            </div>
          </div>

          <button type="submit" disabled={loading} className="btn-primary w-full py-3">
            {loading ? 'Creating account...' : 'Create Account'}
          </button>

          <p className="text-center text-xs text-slate-600">
            Already registered?{' '}
            <Link to="/login" className="text-[#4263EB] font-semibold hover:underline">
              Sign in
            </Link>
          </p>
        </form>
      </div>
    </div>
  );
}

export function ForgotPasswordPage() {
  const [email, setEmail] = useState('');
  const [token, setToken] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [stage, setStage] = useState<'request' | 'reset' | 'done'>('request');
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');

  const handleRequest = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    try {
      const res = await api.post<{ message: string; devResetToken?: string }>('/api/auth/forgot-password', {
        email,
      });
      setMessage(res.message);
      if (res.devResetToken) setToken(res.devResetToken);
      setStage('reset');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Request failed');
    }
  };

  const handleReset = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    try {
      const res = await api.post<{ message: string }>('/api/auth/reset-password', { token, newPassword });
      setMessage(res.message);
      setStage('done');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Reset failed');
    }
  };

  return (
    <div className="min-h-screen bg-[#F7F8FC] flex flex-col justify-center py-12 px-4">
      <div className="max-w-md w-full mx-auto space-y-6">
        <div className="text-center">
          <div className="inline-block mb-4">
            <BrandLogo />
          </div>
          <h1 className="text-2xl font-extrabold text-[#101B35]">Password Recovery</h1>
        </div>

        <div className="card-surface p-6 sm:p-8 space-y-4">
          {error && <div className="p-3 rounded-xl bg-rose-50 text-rose-700 text-xs">{error}</div>}
          {message && <div className="p-3 rounded-xl bg-[#EEF0FF] text-[#4263EB] text-xs">{message}</div>}

          {stage === 'request' && (
            <form onSubmit={handleRequest} className="space-y-4">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">Account Email</label>
                <input
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="you@university.edu"
                  className="input-field"
                />
              </div>
              <button type="submit" className="btn-primary w-full">
                <KeyRound className="w-4 h-4" />
                Send Reset Token
              </button>
            </form>
          )}

          {stage === 'reset' && (
            <form onSubmit={handleReset} className="space-y-4">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">Reset Token</label>
                <input
                  type="text"
                  required
                  value={token}
                  onChange={(e) => setToken(e.target.value)}
                  className="input-field font-mono text-xs"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">New Password (min 8 chars)</label>
                <input
                  type="password"
                  required
                  minLength={8}
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  className="input-field"
                />
              </div>
              <button type="submit" className="btn-primary w-full">Reset Password</button>
            </form>
          )}

          {stage === 'done' && (
            <div className="text-center space-y-4">
              <CheckCircle2 className="w-10 h-10 text-[#20B486] mx-auto" />
              <Link to="/login" className="btn-primary w-full">Proceed to Login</Link>
            </div>
          )}

          <p className="text-center text-xs">
            <Link to="/login" className="text-slate-500 hover:text-[#4263EB]">Back to Sign In</Link>
          </p>
        </div>
      </div>
    </div>
  );
}

export function ProfilePage() {
  const { user, refreshUser } = useAuth();
  const [form, setForm] = useState({
    fullName: user?.fullName || '',
    campusId: user?.campusId || '',
    department: user?.department || '',
    phone: user?.phone || '',
    campusZone: user?.campusZone || '',
  });
  const [saved, setSaved] = useState('');

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaved('');
    await api.patch('/api/auth/profile', form);
    await refreshUser();
    setSaved('Profile updated successfully.');
  };

  return (
    <AppLayout>
      <div className="max-w-2xl space-y-6">
        <div>
          <h1 className="text-2xl font-extrabold text-[#101B35]">Profile &amp; Campus Identity</h1>
          <p className="text-sm text-slate-600 mt-1">
            Private profile details are protected and never shown publicly on lost or found reports.
          </p>
        </div>

        <form onSubmit={handleSave} className="card-surface p-6 space-y-4">
          {saved && (
            <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-[#20B486] text-xs font-semibold">
              {saved}
            </div>
          )}

          <div className="flex items-center justify-between p-3.5 rounded-xl bg-[#EEF0FF]">
            <div className="text-xs">
              <p className="font-bold text-[#101B35]">{user?.email}</p>
              <p className="text-slate-600 uppercase">Role: {user?.role}</p>
            </div>
            <span className="inline-flex items-center gap-1 text-xs font-semibold text-[#20B486]">
              <ShieldCheck className="w-4 h-4" />
              {user?.emailVerified ? 'Verified Campus Account' : 'Pending Verification'}
            </span>
          </div>

          <div className="grid sm:grid-cols-2 gap-4">
            <div className="sm:col-span-2">
              <label className="block text-xs font-semibold text-slate-700 mb-1">Full Name</label>
              <input
                type="text"
                required
                value={form.fullName}
                onChange={(e) => setForm({ ...form, fullName: e.target.value })}
                className="input-field"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Campus ID</label>
              <input
                type="text"
                value={form.campusId}
                onChange={(e) => setForm({ ...form, campusId: e.target.value })}
                className="input-field"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Department</label>
              <input
                type="text"
                value={form.department}
                onChange={(e) => setForm({ ...form, department: e.target.value })}
                className="input-field"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Primary Campus Zone</label>
              <input
                type="text"
                value={form.campusZone}
                onChange={(e) => setForm({ ...form, campusZone: e.target.value })}
                className="input-field"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Private Contact Phone</label>
              <input
                type="text"
                value={form.phone}
                onChange={(e) => setForm({ ...form, phone: e.target.value })}
                className="input-field"
              />
            </div>
          </div>

          <button type="submit" className="btn-primary">Save Profile Changes</button>
        </form>
      </div>
    </AppLayout>
  );
}
