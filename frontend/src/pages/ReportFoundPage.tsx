import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Upload, ShieldAlert, Sparkles, CheckCircle2, ArrowRight, Image as ImageIcon } from 'lucide-react';
import { AppLayout } from '../components/Layout';
import { api, Category } from '../lib/api';

interface FoundResult {
  report: { id: string; report_code: string; item_name: string };
  aiPipeline: {
    traceId: string;
    actionableMatchCount: number;
    notificationsSent: number;
    imageAnalysis?: {
      mode: string;
      detectedObject: string;
      primaryColor: string;
      shape: string;
      generatedDescription: string;
    } | null;
  };
}

export default function ReportFoundPage() {
  const [categories, setCategories] = useState<Category[]>([]);
  const [form, setForm] = useState({
    itemName: '',
    categoryId: '',
    publicDescription: '',
    foundLocation: '',
    foundAt: new Date().toISOString().slice(0, 16),
    visibleCharacteristics: '',
    privateSensitiveDetails: '',
    possessionStatus: 'with_finder',
  });
  const [imageFile, setImageFile] = useState<File | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [result, setResult] = useState<FoundResult | null>(null);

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
    if (!imageFile) {
      setError('Please upload a photograph of the found item so AI Image Intelligence can verify and match it.');
      return;
    }
    setSubmitting(true);
    try {
      const fd = new FormData();
      fd.append('itemName', form.itemName);
      fd.append('categoryId', form.categoryId);
      fd.append('publicDescription', form.publicDescription);
      fd.append('foundLocation', form.foundLocation);
      fd.append('foundAt', new Date(form.foundAt).toISOString());
      fd.append('visibleCharacteristics', form.visibleCharacteristics);
      fd.append('privateSensitiveDetails', form.privateSensitiveDetails);
      fd.append('possessionStatus', form.possessionStatus);
      fd.append('image', imageFile);

      const res = await api.post<FoundResult>('/api/reports/found', fd);
      setResult(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to submit found report');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <AppLayout>
      <div className="max-w-3xl mx-auto space-y-6">
        <div>
          <h1 className="text-2xl font-extrabold text-[#101B35]">Report a Found Item</h1>
          <p className="text-sm text-slate-600 mt-1">
            Sensitive identifying details are kept hidden from public search and used solely for AI ownership verification.
          </p>
        </div>

        {result ? (
          <div className="card-surface p-6 sm:p-8 space-y-5">
            <div className="flex items-center gap-3">
              <div className="w-11 h-11 rounded-2xl bg-emerald-50 text-[#20B486] flex items-center justify-center">
                <CheckCircle2 className="w-6 h-6" />
              </div>
              <div>
                <p className="text-xs font-bold text-[#20B486] uppercase">Found Submission Logged • {result.report.report_code}</p>
                <h2 className="text-xl font-bold text-[#101B35]">{result.report.item_name}</h2>
              </div>
            </div>

            {result.aiPipeline.imageAnalysis && (
              <div className="p-4 rounded-2xl bg-[#EEF0FF] border border-[#DCE1FF] space-y-1.5">
                <div className="flex items-center justify-between text-xs font-bold text-[#4263EB]">
                  <span className="inline-flex items-center gap-1.5">
                    <Sparkles className="w-4 h-4" /> Image Intelligence Extracted
                  </span>
                  <span className="px-2 py-0.5 rounded-full bg-white text-[11px]">{result.aiPipeline.imageAnalysis.mode}</span>
                </div>
                <p className="text-xs text-[#101B35]">{result.aiPipeline.imageAnalysis.generatedDescription}</p>
              </div>
            )}

            <div className="p-4 rounded-2xl bg-slate-50 border border-slate-200 text-sm">
              <p className="font-semibold">
                {result.aiPipeline.actionableMatchCount} matching lost report(s) found • {result.aiPipeline.notificationsSent} alert(s) dispatched
              </p>
              <p className="text-xs text-slate-500 mt-1">Trace ID: {result.aiPipeline.traceId}</p>
            </div>

            <div className="flex gap-3">
              <Link to="/matches" className="btn-primary">
                View Matches <ArrowRight className="w-4 h-4" />
              </Link>
              <Link to="/my-reports" className="btn-outline">My Reports</Link>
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
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">Item Name / Estimated Object *</label>
                <input
                  type="text"
                  required
                  value={form.itemName}
                  onChange={(e) => setForm({ ...form, itemName: e.target.value })}
                  placeholder="e.g., Black Earbud Charging Case"
                  className="input-field"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">Estimated Category *</label>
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
              <label className="block text-xs font-semibold text-slate-700 mb-1.5">Item Photograph *</label>
              <label className="flex flex-col items-center justify-center border-2 border-dashed border-slate-300 rounded-2xl p-6 cursor-pointer hover:border-[#4263EB] hover:bg-[#EEF0FF]/30 transition">
                {previewUrl ? (
                  <img src={previewUrl} alt="Found item preview" className="max-h-48 rounded-xl object-contain" />
                ) : (
                  <div className="text-center space-y-2">
                    <ImageIcon className="w-8 h-8 text-slate-400 mx-auto" />
                    <p className="text-xs font-semibold text-slate-600">Upload a clear photo (avoid showing full ID numbers)</p>
                  </div>
                )}
                <input type="file" accept="image/png,image/jpeg,image/webp" onChange={handleImageChange} className="hidden" />
              </label>
            </div>

            <div className="grid sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">Found Location *</label>
                <input
                  type="text"
                  required
                  value={form.foundLocation}
                  onChange={(e) => setForm({ ...form, foundLocation: e.target.value })}
                  placeholder="e.g., Main Library Reading Room"
                  className="input-field"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">Date &amp; Approximate Time Found *</label>
                <input
                  type="datetime-local"
                  required
                  value={form.foundAt}
                  onChange={(e) => setForm({ ...form, foundAt: e.target.value })}
                  className="input-field"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1.5">Public Visible Characteristics *</label>
              <input
                type="text"
                value={form.visibleCharacteristics}
                onChange={(e) => setForm({ ...form, visibleCharacteristics: e.target.value })}
                placeholder="General color, outer shape, brand family (no sensitive numbers)"
                className="input-field"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1.5">Additional Public Description *</label>
              <textarea
                rows={2}
                required
                value={form.publicDescription}
                onChange={(e) => setForm({ ...form, publicDescription: e.target.value })}
                placeholder="Where on the desk/floor it was found and general condition..."
                className="input-field"
              />
            </div>

            <div className="p-4 rounded-2xl bg-amber-50/70 border border-amber-200 space-y-2">
              <label className="flex items-center gap-1.5 text-xs font-bold text-amber-900">
                <ShieldAlert className="w-4 h-4 text-amber-600" />
                Private Verification Details (Hidden from Public &amp; Claimants)
              </label>
              <input
                type="text"
                value={form.privateSensitiveDetails}
                onChange={(e) => setForm({ ...form, privateSensitiveDetails: e.target.value })}
                placeholder="e.g., Serial #XJ92, contents inside wallet, unique sticker inside..."
                className="input-field bg-white"
              />
              <p className="text-[11px] text-amber-800">
                Never displayed publicly. Used only by AI &amp; Staff to verify the true owner.
              </p>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1.5">Current Possession Status *</label>
              <select
                value={form.possessionStatus}
                onChange={(e) => setForm({ ...form, possessionStatus: e.target.value })}
                className="input-field"
              >
                <option value="with_finder">Currently with me (Finder)</option>
                <option value="lost_and_found_desk">Turned in to Student Union Lost &amp; Found Desk</option>
                <option value="turned_in_security">Turned in to Campus Security Office</option>
              </select>
            </div>

            <button type="submit" disabled={submitting} className="btn-primary w-full py-3">
              <Upload className="w-4 h-4" />
              {submitting ? 'Analyzing Image & Matching Lost Reports...' : 'Submit Found Item Report'}
            </button>
          </form>
        )}
      </div>
    </AppLayout>
  );
}
