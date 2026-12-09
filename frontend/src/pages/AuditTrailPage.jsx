import React, { useEffect, useState } from 'react';
import { ScrollText, ShieldCheck, ShieldAlert, RefreshCw } from 'lucide-react';
import api from '../api/client';
import { StatusBadge, formatTimestamp } from '../components/StatusBadge';

export function AuditTrailPage() {
  const [logs, setLogs] = useState([]);
  const [verification, setVerification] = useState(null);
  const [loading, setLoading] = useState(true);
  const [verifying, setVerifying] = useState(false);
  const [error, setError] = useState('');

  const loadAudit = async () => {
    setLoading(true);
    setError('');
    try {
      const [logsRes, verifyRes] = await Promise.all([
        api.get('/audit/my'),
        api.get('/audit/verify'),
      ]);
      setLogs(logsRes.data.logs);
      setVerification(verifyRes.data.verification);
    } catch (err) {
      setError(err.response?.data?.error || 'Failed to load audit records.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadAudit();
  }, []);

  const handleVerify = async () => {
    setVerifying(true);
    try {
      const res = await api.get('/audit/verify');
      setVerification(res.data.verification);
    } catch (err) {
      setError(err.response?.data?.error || 'Verification check failed.');
    } finally {
      setVerifying(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-white flex items-center gap-2">
            <ScrollText className="w-6 h-6 text-emerald-400" />
            Tamper-Evident Audit Trail
          </h1>
          <p className="text-sm text-slate-400 mt-1">
            Append-only SHA-256 hash-chained log of events on your owned documents and logins.
          </p>
        </div>

        <button
          onClick={handleVerify}
          disabled={verifying}
          className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 border border-slate-700 text-slate-200 text-sm font-medium transition"
        >
          <RefreshCw className={`w-4 h-4 ${verifying ? 'animate-spin' : ''}`} />
          Verify Hash Chain
        </button>
      </div>

      {verification && (
        <div
          className={`p-4 rounded-2xl border flex items-center justify-between gap-4 ${
            verification.valid
              ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-200'
              : 'bg-rose-500/10 border-rose-500/30 text-rose-200'
          }`}
        >
          <div className="flex items-center gap-3">
            {verification.valid ? (
              <ShieldCheck className="w-6 h-6 text-emerald-400 shrink-0" />
            ) : (
              <ShieldAlert className="w-6 h-6 text-rose-400 shrink-0" />
            )}
            <div>
              <p className="font-semibold text-sm">
                {verification.valid
                  ? `Cryptographic Hash Chain Verified (${verification.totalEntries} entries intact)`
                  : `Hash Chain Integrity Violation Detected at Entry #${verification.brokenAtId}`}
              </p>
              <p className="text-xs opacity-80">
                {verification.reason || `Last checked: ${formatTimestamp(verification.verifiedAt)}`}
              </p>
            </div>
          </div>
        </div>
      )}

      {error && (
        <div className="p-4 rounded-xl bg-rose-500/10 border border-rose-500/30 text-rose-300 text-sm">
          {error}
        </div>
      )}

      {loading ? (
        <div className="text-slate-400">Loading audit logs...</div>
      ) : (
        <div className="rounded-2xl bg-slate-900 border border-slate-800 overflow-x-auto">
          <table className="w-full text-left border-collapse text-sm">
            <thead>
              <tr className="border-b border-slate-800 text-xs uppercase tracking-wider text-slate-400">
                <th className="py-3.5 px-5">Seq #</th>
                <th className="py-3.5 px-5">Action</th>
                <th className="py-3.5 px-5">Actor</th>
                <th className="py-3.5 px-5">Document</th>
                <th className="py-3.5 px-5">Timestamp</th>
                <th className="py-3.5 px-5">Entry Hash (Prefix)</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800">
              {logs.map((entry) => (
                <tr key={entry.id} className="hover:bg-slate-800/40">
                  <td className="py-3 px-5 text-slate-400 font-mono text-xs">#{entry.id}</td>
                  <td className="py-3 px-5">
                    <StatusBadge label={entry.action} />
                  </td>
                  <td className="py-3 px-5 text-slate-200">{entry.actor_email}</td>
                  <td className="py-3 px-5 text-slate-300">
                    {entry.document_filename || <span className="text-slate-500">N/A (Session)</span>}
                  </td>
                  <td className="py-3 px-5 text-slate-400 text-xs">
                    {formatTimestamp(entry.timestamp)}
                  </td>
                  <td className="py-3 px-5 font-mono text-xs text-slate-400">
                    {entry.entry_hash.slice(0, 16)}...
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
