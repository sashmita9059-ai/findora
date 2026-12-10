import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Upload, Sparkles, Lock, CheckCircle2, ArrowRight, Image as ImageIcon } from 'lucide-react';
import { AppLayout } from '../components/Layout';
import { api, Category } from '../lib/api';

interface SubmissionResult {
  report: {
    id: string;
    report_code: string;
    item_name: string;
    status: string;
  };
  aiPipeline: {
    traceId: string;
    matchCount: number;
    actionableMatchCount: number;
    notificationsSent: number;
    imageAnalysis?: {
      mode: string;
      provider: string;
      detectedObject: string;
      primaryColor: string;
      shape: string;
      generatedDescription: string;
    } | null;
  };
}

export default function ReportLostPage() {
  const [categories, setCategories] = useState<Category[]>([]);
  const [form, setForm] = useState({
    itemName: '',
    categoryId: '',
    publicDescription: '',
    lastSeenLocation: '',
    lostAt: new Date(Date.now() - 3600 * 1000).toISOString().slice(0, 16),
    identifyingCharacteristics: '',
    privateOwnershipClues: '',
  });
  const [imageFile, setImageFile] = useState<File | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [result, setResult] = useState<SubmissionResult | null>(null);

  useEffect(() => {
    api.get<{ categories: Category[] }>('/api/reports/categories').then((res) => {
      setCategories(res.categories);
      if (res.categories[0]) {
        setForm((prev) => ({ ...prev, categoryId: res.categories[0].id }));
      }
    });
  }, []);

  const handleImageChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setImageFile(file);
    setPreviewUrl(URL.createObjectURL(file));
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setSubmitting(true);
    try {
      const fd = new FormData();
      fd.append('itemName', form.itemName);
      fd.append('categoryId', form.categoryId);
      fd.append('publicDescription', form.publicDescription);
      fd.append('lastSeenLocation', form.lastSeenLocation);
      fd.append('lostAt', new Date(form.lostAt).toISOString());
      fd.append('identifyingCharacteristics', form.identifyingCharacteristics);
      fd.append('privateOwnershipClues', form.privateOwnershipClues);
      if (imageFile) fd.append('image', imageFile);

      const res = await api.post<SubmissionResult>('/api/reports/lost', fd);
      setResult(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to submit lost report');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <AppLayout>
      <div className="max-w-3xl mx-auto space-y-6">
        <div>
          <h1 className="text-2xl font-extrabold text-[#101B35]">Report a Lost Item</h1>
          <p className="text-sm text-slate-600 mt-1">
            Our 6-agent AI orchestrator immediately analyzes your report, extracts image intelligence, and searches all found items.
          </p>
        </div>

        {result ? (
          <div className="card-surface p-6 sm:p-8 space-y-5">
            <div className="flex items-center gap-3">
              <div className="w-11 h-11 rounded-2xl bg-emerald-50 text-[#20B486] flex items-center justify-center">
                <CheckCircle2 className="w-6 h-6" />
              </div>
              <div>
                <p className="text-xs font-bold text-[#20B486] uppercase">Report Registered • {result.report.report_code}</p>
                <h2 className="text-xl font-bold text-[#101B35]">{result.report.item_name}</h2>
              </div>
            </div>

            {result.aiPipeline.imageAnalysis && (
              <div className="p-4 rounded-2xl bg-[#EEF0FF] border border-[#DCE1FF] space-y-2">
                <div className="flex items-center justify-between text-xs font-bold text-[#4263EB]">
                  <span className="inline-flex items-center gap-1.5">
                    <Sparkles className="w-4 h-4" /> AI Image Analysis Complete
                  </span>
                  <span className="px-2 py-0.5 rounded-full bg-white text-[11px]">
                    {result.aiPipeline.imageAnalysis.mode}
                  </span>
                </div>
                <p className="text-xs text-[#101B35]">
                  <strong>Detected:</strong> {result.aiPipeline.imageAnalysis.detectedObject} •{' '}
                  <strong>Color:</strong> {result.aiPipeline.imageAnalysis.primaryColor} •{' '}
                  <strong>Shape:</strong> {result.aiPipeline.imageAnalysis.shape}
                </p>
                <p className="text-xs text-slate-600">{result.aiPipeline.imageAnalysis.generatedDescription}</p>
              </div>
            )}

            <div className="p-4 rounded-2xl bg-slate-50 border border-slate-200 text-sm">
              <p className="font-semibold text-[#101B35]">
                Matchmaking Result: {result.aiPipeline.actionableMatchCount} actionable potential match(es) discovered
              </p>
              <p className="text-xs text-slate-500 mt-1">Agent Trace ID: {result.aiPipeline.traceId}</p>
            </div>

            <div className="flex flex-wrap gap-3">
              <Link to="/matches" className="btn-primary">
                View AI Matches <ArrowRight className="w-4 h-4" />
              </Link>
              <Link to="/my-reports" className="btn-outline">Go to My Reports</Link>
            </div>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="card-surface p-6 sm:p-8 space-y-5">
            {error && (
              <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs font-medium">
                {error}
              </div>
            )}

            <div className="grid sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">Item Name *</label>
                <input
                  type="text"
                  required
                  value={form.itemName}
                  onChange={(e) => setForm({ ...form, itemName: e.target.value })}
                  placeholder="e.g., Black Wireless Earbud Charging Case"
                  className="input-field"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">Category *</label>
                <select
                  value={form.categoryId}
                  onChange={(e) => setForm({ ...form, categoryId: e.target.value })}
                  className="input-field"
                >
                  {categories.map((cat) => (
                    <option key={cat.id} value={cat.id}>{cat.name}</option>
                  ))}
                </select>
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1.5">Detailed Description *</label>
              <textarea
                rows={3}
                required
                value={form.publicDescription}
                onChange={(e) => setForm({ ...form, publicDescription: e.target.value })}
                placeholder="Describe brand, color, size, case, or context where it went missing..."
                className="input-field"
              />
            </div>

            <div className="grid sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">Last Seen Location *</label>
                <input
                  type="text"
                  required
                  value={form.lastSeenLocation}
                  onChange={(e) => setForm({ ...form, lastSeenLocation: e.target.value })}
                  placeholder="e.g., Main Library 2nd Floor Quiet Zone"
                  className="input-field"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">Date &amp; Approximate Time Lost *</label>
                <input
                  type="datetime-local"
                  required
                  value={form.lostAt}
                  onChange={(e) => setForm({ ...form, lostAt: e.target.value })}
                  className="input-field"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1.5">Identifying Characteristics</label>
              <input
                type="text"
                value={form.identifyingCharacteristics}
                onChange={(e) => setForm({ ...form, identifyingCharacteristics: e.target.value })}
                placeholder="Visible scratches, color accents, model details..."
                className="input-field"
              />
            </div>

            <div className="p-4 rounded-2xl bg-[#EEF0FF]/70 border border-[#DCE1FF] space-y-2">
              <label className="flex items-center gap-1.5 text-xs font-bold text-[#101B35]">
                <Lock className="w-3.5 h-3.5 text-[#4263EB]" />
                Private Ownership Clues (Never Shown Publicly)
              </label>
              <input
                type="text"
                value={form.privateOwnershipClues}
                onChange={(e) => setForm({ ...form, privateOwnershipClues: e.target.value })}
                placeholder="e.g., Astronaut sticker inside lid, last 4 serial digits, lock-screen photo..."
                className="input-field bg-white"
              />
              <p className="text-[11px] text-slate-600">
                Encrypted and used exclusively by the Ownership Verification Agent to verify your claim.
              </p>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1.5">Upload Item Photograph (Optional, PNG/JPEG/WebP up to 5MB)</label>
              <label className="flex flex-col items-center justify-center border-2 border-dashed border-slate-300 rounded-2xl p-6 cursor-pointer hover:border-[#4263EB] hover:bg-[#EEF0FF]/30 transition">
                {previewUrl ? (
                  <img src={previewUrl} alt="Upload preview" className="max-h-44 rounded-xl object-contain" />
                ) : (
                  <div className="text-center space-y-2">
                    <ImageIcon className="w-8 h-8 text-slate-400 mx-auto" />
                    <p className="text-xs font-semibold text-slate-600">Click to select a photo for AI Vision analysis</p>
                  </div>
                )}
                <input type="file" accept="image/png,image/jpeg,image/webp" onChange={handleImageChange} className="hidden" />
              </label>
            </div>

            <button type="submit" disabled={submitting} className="btn-primary w-full py-3">
              <Upload className="w-4 h-4" />
              {submitting ? 'Running AI Analysis & Matchmaking...' : 'Submit Lost Item Report'}
            </button>
          </form>
        )}
      </div>
    </AppLayout>
  );
}
