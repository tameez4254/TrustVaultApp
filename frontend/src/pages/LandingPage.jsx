import React from 'react';
import { Link } from 'react-router-dom';
import { ShieldCheck, Lock, Eye, History, ArrowRight, CheckCircle2 } from 'lucide-react';
import { useAuth } from '../context/AuthContext';

export function LandingPage() {
  const { user } = useAuth();

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100">
      <header className="border-b border-slate-800/80 bg-slate-950/90 backdrop-blur">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-lg bg-emerald-500/15 border border-emerald-500/30 flex items-center justify-center text-emerald-400">
              <ShieldCheck className="w-5 h-5" />
            </div>
            <span className="font-semibold text-white text-lg">TrustVault</span>
          </div>
          <div className="flex items-center gap-3">
            {user ? (
              <Link
                to="/dashboard"
                className="px-4 py-2 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-semibold text-sm transition"
              >
                Open Vault Dashboard
              </Link>
            ) : (
              <>
                <Link
                  to="/login"
                  className="px-4 py-2 rounded-lg text-slate-300 hover:text-white text-sm font-medium transition"
                >
                  Sign In
                </Link>
                <Link
                  to="/register"
                  className="px-4 py-2 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-semibold text-sm transition"
                >
                  Create Account
                </Link>
              </>
            )}
          </div>
        </div>
      </header>

      <main className="max-w-6xl mx-auto px-4 sm:px-6 py-16 sm:py-24">
        <div className="max-w-3xl">
          <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-emerald-500/10 border border-emerald-500/30 text-emerald-300 text-xs font-medium mb-6">
            <Lock className="w-3.5 h-3.5" />
            Server-Verified Authorization &amp; Tamper-Evident Audit Chain
          </div>
          <h1 className="text-4xl sm:text-5xl font-bold tracking-tight text-white leading-tight">
            Confidential Document Sharing with Immediate Revocation.
          </h1>
          <p className="mt-5 text-lg text-slate-300 leading-relaxed">
            TrustVault keeps every uploaded document private by default in non-public storage,
            enforces strict server-side View vs. Download permissions on every request, revokes
            access immediately, and logs every security event in an append-only SHA-256 hash chain.
          </p>
          <div className="mt-8 flex flex-wrap gap-4">
            <Link
              to={user ? '/dashboard' : '/register'}
              className="inline-flex items-center gap-2 px-6 py-3 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-semibold transition"
            >
              {user ? 'Go to Dashboard' : 'Get Started Securely'}
              <ArrowRight className="w-4 h-4" />
            </Link>
            <Link
              to="/login"
              className="inline-flex items-center gap-2 px-6 py-3 rounded-xl bg-slate-900 hover:bg-slate-800 border border-slate-700 text-slate-200 font-medium transition"
            >
              Sign In to Existing Account
            </Link>
          </div>
        </div>

        <div className="mt-16 grid grid-cols-1 md:grid-cols-3 gap-6">
          <div className="p-6 rounded-2xl bg-slate-900/70 border border-slate-800">
            <Lock className="w-8 h-8 text-emerald-400 mb-4" />
            <h2 className="text-lg font-semibold text-white">Private by Default</h2>
            <p className="mt-2 text-sm text-slate-400 leading-relaxed">
              Documents are stored in a private Supabase bucket and streamed exclusively through
              authenticated backend endpoints after database authorization checks.
            </p>
          </div>
          <div className="p-6 rounded-2xl bg-slate-900/70 border border-slate-800">
            <Eye className="w-8 h-8 text-cyan-400 mb-4" />
            <h2 className="text-lg font-semibold text-white">Granular &amp; Revocable Shares</h2>
            <p className="mt-2 text-sm text-slate-400 leading-relaxed">
              Grant View-only or Download permissions to verified users. Revoking a share updates
              PostgreSQL immediately—blocking previously valid IDs on the very next request.
            </p>
          </div>
          <div className="p-6 rounded-2xl bg-slate-900/70 border border-slate-800">
            <History className="w-8 h-8 text-indigo-400 mb-4" />
            <h2 className="text-lg font-semibold text-white">SHA-256 Audit Chain</h2>
            <p className="mt-2 text-sm text-slate-400 leading-relaxed">
              Every login, upload, share, revocation, view, download, and deletion is written
              transactionally into an append-only, trigger-protected cryptographic hash chain.
            </p>
          </div>
        </div>

        <div className="mt-12 p-6 rounded-2xl bg-slate-900/50 border border-slate-800">
          <h3 className="text-sm font-semibold uppercase tracking-wider text-slate-400 mb-4">
            Built-In Security Guarantees
          </h3>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 text-sm text-slate-300">
            {[
              'HTTP-only PostgreSQL-backed sessions',
              'Synchronizer-token CSRF protection',
              'Magic-byte & MIME upload verification',
              'No public URLs or long-lived signed links',
              'Cache-Control: no-store on all file streams',
              'Owner-only sharing, revocation & audit inspection',
            ].map((item) => (
              <div key={item} className="flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
                <span>{item}</span>
              </div>
            ))}
          </div>
        </div>
      </main>
    </div>
  );
}
