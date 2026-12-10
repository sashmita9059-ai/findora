import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowRight,
  Brain,
  Camera,
  CheckCircle2,
  Cpu,
  Lock,
  SearchX,
  PackageCheck,
  ShieldCheck,
  Sparkles,
  Users,
  BellRing,
  Truck,
} from 'lucide-react';
import { BrandLogo } from '../components/Layout';
import { api } from '../lib/api';
import { useAuth } from '../context/AuthContext';

interface PublicStats {
  totalLost: number;
  totalFound: number;
  totalMatches: number;
  totalRecovered: number;
  activeAgents: number;
}

const AGENTS = [
  {
    step: '01',
    name: 'Report Analysis Agent',
    desc: 'Extracts structured attributes, colors, brands, campus zones, and flags missing details.',
    icon: Brain,
  },
  {
    step: '02',
    name: 'Image Intelligence Agent',
    desc: 'Analyzes uploaded item photos for object category, colors, shape, patterns, and visual embeddings.',
    icon: Camera,
  },
  {
    step: '03',
    name: 'Matchmaking Agent',
    desc: 'Runs weighted multi-factor scoring (Image 35%, Text 25%, Category 15%, Location 10%, Time 10%, Attrs 5%).',
    icon: Cpu,
  },
  {
    step: '04',
    name: 'Ownership Verification Agent',
    desc: 'Generates confidential verification questions from private clues without ever leaking answers.',
    icon: Lock,
  },
  {
    step: '05',
    name: 'Notification Agent',
    desc: 'Dispatches deduplicated match alerts, verification updates, and collection readiness notices.',
    icon: BellRing,
  },
  {
    step: '06',
    name: 'Recovery Coordination Agent',
    desc: 'Coordinates safe staff-supervised pickup desks, handover codes, and dual recovery confirmations.',
    icon: Truck,
  },
];

export default function LandingPage() {
  const { user } = useAuth();
  const [stats, setStats] = useState<PublicStats>({
    totalLost: 0,
    totalFound: 0,
    totalMatches: 0,
    totalRecovered: 0,
    activeAgents: 6,
  });

  useEffect(() => {
    api
      .get<PublicStats>('/api/public/stats')
      .then(setStats)
      .catch(() => {});
  }, []);

  return (
    <div className="min-h-screen bg-[#F7F8FC] text-[#101B35]">
      {/* Navigation */}
      <header className="sticky top-0 z-40 bg-white/90 backdrop-blur border-b border-slate-200/80">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between">
          <BrandLogo />
          <nav className="hidden md:flex items-center gap-8 text-sm font-medium text-slate-600">
            <a href="#how-it-works" className="hover:text-[#4263EB] transition">How It Works</a>
            <a href="#ai-capabilities" className="hover:text-[#4263EB] transition">AI Intelligence</a>
            <a href="#multi-agent" className="hover:text-[#4263EB] transition">Multi-Agent System</a>
          </nav>
          <div className="flex items-center gap-3">
            {user ? (
              <Link to="/dashboard" className="btn-primary">
                Open Dashboard
                <ArrowRight className="w-4 h-4" />
              </Link>
            ) : (
              <>
                <Link to="/login" className="btn-outline">Sign In</Link>
                <Link to="/signup" className="btn-primary">Get Started</Link>
              </>
            )}
          </div>
        </div>
      </header>

      {/* Hero Section */}
      <section className="relative overflow-hidden bg-white border-b border-slate-200/80">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-16 lg:py-24 grid lg:grid-cols-12 gap-12 items-center">
          <div className="lg:col-span-7 space-y-6">
            <div className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full bg-[#EEF0FF] text-[#4263EB] text-xs font-semibold">
              <Sparkles className="w-3.5 h-3.5" />
              6-Agent Autonomous Campus Lost &amp; Found Platform
            </div>
            <h1 className="text-4xl sm:text-5xl lg:text-6xl font-extrabold tracking-tight text-[#101B35] leading-[1.08]">
              Lost Something? <br />
              <span className="text-[#4263EB]">Let AI Find It.</span>
            </h1>
            <p className="text-lg text-slate-600 max-w-2xl leading-relaxed">
              FINDORA AI replaces scattered WhatsApp groups and physical notice boards with computer vision,
              semantic multi-factor matching, confidential ownership verification, and staff-supervised campus recovery.
            </p>
            <div className="flex flex-wrap gap-4 pt-2">
              <Link to={user ? '/report-lost' : '/login?redirect=/report-lost'} className="btn-primary px-6 py-3.5 text-base">
                <SearchX className="w-5 h-5" />
                Report Lost Item
              </Link>
              <Link to={user ? '/report-found' : '/login?redirect=/report-found'} className="btn-secondary px-6 py-3.5 text-base">
                <PackageCheck className="w-5 h-5" />
                Report Found Item
              </Link>
            </div>
            <div className="flex flex-wrap items-center gap-6 pt-4 text-xs font-medium text-slate-500">
              <span className="inline-flex items-center gap-1.5">
                <ShieldCheck className="w-4 h-4 text-[#20B486]" />
                Private Details Never Exposed Publicly
              </span>
              <span className="inline-flex items-center gap-1.5">
                <CheckCircle2 className="w-4 h-4 text-[#20B486]" />
                Staff-Verified Handover Workflow
              </span>
            </div>
          </div>

          {/* Interactive Match Preview Card */}
          <div className="lg:col-span-5">
            <div className="bg-[#101B35] text-white rounded-3xl p-6 sm:p-8 shadow-elevated space-y-5">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold uppercase tracking-wider text-slate-400">
                  Live AI Pipeline Example
                </span>
                <span className="px-2.5 py-1 rounded-full text-xs font-bold bg-[#20B486]/20 text-[#20B486]">
                  92% High Match
                </span>
              </div>
              <div className="bg-white/5 border border-white/10 rounded-2xl p-4 space-y-2">
                <p className="text-sm font-semibold text-white">Black Wireless Earbud Charging Case</p>
                <p className="text-xs text-slate-300">
                  Vision AI: Oval silhouette • Matte Black • Green LED indicator • Electronics
                </p>
              </div>
              <div className="space-y-2.5 text-xs">
                {[
                  { label: 'Image Similarity (35%)', pct: 94 },
                  { label: 'Description Match (25%)', pct: 91 },
                  { label: 'Category & Campus Zone (25%)', pct: 95 },
                  { label: 'Time & Attributes (15%)', pct: 88 },
                ].map((row) => (
                  <div key={row.label} className="space-y-1">
                    <div className="flex justify-between text-slate-300">
                      <span>{row.label}</span>
                      <span className="font-semibold text-white">{row.pct}%</span>
                    </div>
                    <div className="h-1.5 rounded-full bg-white/10 overflow-hidden">
                      <div className="h-full bg-[#4263EB] rounded-full" style={{ width: `${row.pct}%` }} />
                    </div>
                  </div>
                ))}
              </div>
              <div className="pt-2 border-t border-white/10 flex items-center justify-between text-xs text-slate-300">
                <span>Ownership Verification Guard</span>
                <span className="text-[#20B486] font-semibold">Protected Clues Active</span>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Statistics Bar */}
      <section className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 -mt-8 relative z-10">
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          {[
            { label: 'Lost Reports Logged', value: stats.totalLost },
            { label: 'Found Items Registered', value: stats.totalFound },
            { label: 'AI Matches Discovered', value: stats.totalMatches },
            { label: 'Specialized AI Agents', value: stats.activeAgents },
          ].map((stat) => (
            <div key={stat.label} className="card-surface p-5 text-center">
              <p className="text-3xl font-extrabold text-[#101B35]">{stat.value}</p>
              <p className="text-xs font-medium text-slate-500 mt-1">{stat.label}</p>
            </div>
          ))}
        </div>
      </section>

      {/* How It Works */}
      <section id="how-it-works" className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-20">
        <div className="text-center max-w-2xl mx-auto mb-12">
          <h2 className="text-3xl font-extrabold text-[#101B35]">How FINDORA AI Works</h2>
          <p className="text-slate-600 mt-3">
            Submit a report once and let our automated orchestration engine analyze, match, verify, and coordinate safe recovery.
          </p>
        </div>
        <div className="grid md:grid-cols-4 gap-6">
          {[
            { num: '1', title: 'Report & Upload', desc: 'Submit lost or found details with an item photo and private ownership clues.' },
            { num: '2', title: 'AI Vision & Matching', desc: 'Our agents extract visual embeddings, colors, and score every potential match.' },
            { num: '3', title: 'Private Verification', desc: 'Claimants answer AI-generated questions based on hidden details only the owner knows.' },
            { num: '4', title: 'Safe Campus Handover', desc: 'Staff verify possession and coordinate pickup with a secure 6-digit handover code.' },
          ].map((step) => (
            <div key={step.num} className="card-surface p-6 space-y-3">
              <div className="w-10 h-10 rounded-xl bg-[#EEF0FF] text-[#4263EB] font-extrabold flex items-center justify-center">
                {step.num}
              </div>
              <h3 className="font-bold text-lg">{step.title}</h3>
              <p className="text-sm text-slate-600 leading-relaxed">{step.desc}</p>
            </div>
          ))}
        </div>
      </section>

      {/* AI Capabilities */}
      <section id="ai-capabilities" className="bg-white border-y border-slate-200/80 py-20">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 grid lg:grid-cols-3 gap-8">
          <div className="space-y-3">
            <div className="w-11 h-11 rounded-2xl bg-[#EEF0FF] text-[#4263EB] flex items-center justify-center">
              <Camera className="w-5 h-5" />
            </div>
            <h3 className="text-xl font-bold">Image Intelligence Engine</h3>
            <p className="text-sm text-slate-600 leading-relaxed">
              Identifies probable category, dominant colors, shapes, surface patterns, and generates 48-D visual embeddings
              with seamless Gemini/OpenAI Vision integration or transparent local pixel intelligence fallback.
            </p>
          </div>
          <div className="space-y-3">
            <div className="w-11 h-11 rounded-2xl bg-[#EEF0FF] text-[#4263EB] flex items-center justify-center">
              <ShieldCheck className="w-5 h-5" />
            </div>
            <h3 className="text-xl font-bold">Fraud-Resistant Verification</h3>
            <p className="text-sm text-slate-600 leading-relaxed">
              Sensitive serial numbers, ID digits, and wallet contents remain encrypted and hidden from public pages,
              powering private verification questions and mandatory staff approval for high-value items.
            </p>
          </div>
          <div className="space-y-3">
            <div className="w-11 h-11 rounded-2xl bg-[#EEF0FF] text-[#4263EB] flex items-center justify-center">
              <Users className="w-5 h-5" />
            </div>
            <h3 className="text-xl font-bold">Campus-Ready &amp; Scalable</h3>
            <p className="text-sm text-slate-600 leading-relaxed">
              Built for universities today with zone-aware matching and role-based dashboards for Students, Security Staff,
              and Administrators — ready to scale to airports, malls, and conferences.
            </p>
          </div>
        </div>
      </section>

      {/* Multi-Agent Workflow */}
      <section id="multi-agent" className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-20">
        <div className="text-center max-w-2xl mx-auto mb-12">
          <h2 className="text-3xl font-extrabold text-[#101B35]">6-Agent Coordinated Architecture</h2>
          <p className="text-slate-600 mt-3">
            Deterministic state transitions paired with specialized agents communicating through structured, logged tasks.
          </p>
        </div>
        <div className="grid md:grid-cols-2 lg:grid-cols-3 gap-6">
          {AGENTS.map((agent) => {
            const Icon = agent.icon;
            return (
              <div key={agent.step} className="card-surface p-6 space-y-3 hover:border-[#4263EB]/40 transition">
                <div className="flex items-center justify-between">
                  <div className="w-10 h-10 rounded-xl bg-[#EEF0FF] text-[#4263EB] flex items-center justify-center">
                    <Icon className="w-5 h-5" />
                  </div>
                  <span className="text-xs font-bold text-slate-400">AGENT {agent.step}</span>
                </div>
                <h3 className="font-bold text-base">{agent.name}</h3>
                <p className="text-sm text-slate-600 leading-relaxed">{agent.desc}</p>
              </div>
            );
          })}
        </div>
      </section>

      {/* Footer */}
      <footer className="bg-[#101B35] text-slate-300 py-10">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 flex flex-col sm:flex-row items-center justify-between gap-4">
          <BrandLogo dark />
          <p className="text-xs text-slate-400">
            FINDORA AI • Intelligent Campus Lost &amp; Found Platform • Secure Multi-Agent Recovery
          </p>
          <div className="flex gap-5 text-xs">
            <Link to="/login" className="hover:text-white">Sign In</Link>
            <Link to="/signup" className="hover:text-white">Register</Link>
          </div>
        </div>
      </footer>
    </div>
  );
}
