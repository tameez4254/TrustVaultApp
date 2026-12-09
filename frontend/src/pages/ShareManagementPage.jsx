import React, { useEffect, useState, useCallback } from 'react';
import { useParams, Link } from 'react-router-dom';
import { Share2, UserPlus, Ban, ArrowLeft, AlertCircle, CheckCircle2 } from 'lucide-react';
import api from '../api/client';
import { StatusBadge, formatTimestamp } from '../components/StatusBadge';

export function ShareManagementPage() {
  const { id } = useParams();
  const [doc, setDoc] = useState(null);
  const [shares, setShares] = useState([]);
  const [recipientEmail, setRecipientEmail] = useState('');
  const [permission, setPermission] = useState('view');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');

  const loadData = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const [docRes, sharesRes] = await Promise.all([
        api.get(`/documents/${id}`),
        api.get(`/documents/${id}/shares`),
      ]);
      setDoc(docRes.data.document);
      setShares(sharesRes.data.shares);
    } catch (err) {
      setError(err.response?.data?.error || 'Unable to load sharing controls.');
    } finally {
      setLoading(false);
    }
  }, [id]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const handleGrantShare = async (e) => {
    e.preventDefault();
    setError('');
    setMessage('');
    try {
      await api.post(`/documents/${id}/share`, { recipientEmail, permission });
      setRecipientEmail('');
      setMessage('Access granted and recorded in the audit chain.');
      await loadData();
    } catch (err) {
      setError(err.response?.data?.error || 'Failed to share document.');
    }
  };

  const handlePermissionChange = async (shareId, nextPermission) => {
    setError('');
    setMessage('');
    try {
      await api.patch(`/documents/${id}/shares/${shareId}`, { permission: nextPermission });
      setMessage('Permission updated.');
      await loadData();
    } catch (err) {
      setError(err.response?.data?.error || 'Failed to update permission.');
    }
  };

  const handleRevoke = async (shareId, email) => {
    setError('');
    setMessage('');
    try {
      await api.delete(`/documents/${id}/shares/${shareId}`);
      setMessage(`Access for ${email} revoked immediately.`);
      await loadData();
    } catch (err) {
      setError(err.response?.data?.error || 'Failed to revoke access.');
    }
  };

  if (loading) return <div className="text-slate-400">Loading share settings...</div>;

  return (
    <div className="max-w-4xl mx-auto space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <Link
            to={`/documents/${id}`}
            className="inline-flex items-center gap-1 text-xs text-slate-400 hover:text-white mb-2"
          >
            <ArrowLeft className="w-3.5 h-3.5" /> Back to Document
          </Link>
          <h1 className="text-2xl font-bold text-white flex items-center gap-2">
            <Share2 className="w-6 h-6 text-indigo-400" />
            Share Management
          </h1>
          {doc && <p className="text-sm text-slate-400 mt-1">Document: {doc.original_filename}</p>}
        </div>
      </div>

      {error && (
        <div className="p-3.5 rounded-xl bg-rose-500/10 border border-rose-500/30 text-rose-300 text-sm flex items-center gap-2">
          <AlertCircle className="w-4 h-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {message && (
        <div className="p-3.5 rounded-xl bg-emerald-500/10 border border-emerald-500/30 text-emerald-300 text-sm flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span>{message}</span>
        </div>
      )}

      <div className="p-6 rounded-2xl bg-slate-900 border border-slate-800">
        <h2 className="text-base font-semibold text-white mb-4 flex items-center gap-2">
          <UserPlus className="w-4 h-4 text-emerald-400" />
          Grant Access to Registered User
        </h2>
        <form onSubmit={handleGrantShare} className="grid grid-cols-1 sm:grid-cols-12 gap-3">
          <input
            type="email"
            required
            value={recipientEmail}
            onChange={(e) => setRecipientEmail(e.target.value)}
            placeholder="recipient@company.com"
            className="sm:col-span-6 px-3.5 py-2.5 rounded-lg bg-slate-950 border border-slate-700 text-white placeholder-slate-500 text-sm focus:outline-none focus:border-emerald-500"
          />
          <select
            value={permission}
            onChange={(e) => setPermission(e.target.value)}
            className="sm:col-span-3 px-3.5 py-2.5 rounded-lg bg-slate-950 border border-slate-700 text-white text-sm focus:outline-none focus:border-emerald-500"
          >
            <option value="view">VIEW only</option>
            <option value="download">DOWNLOAD (View + Download)</option>
          </select>
          <button
            type="submit"
            className="sm:col-span-3 py-2.5 px-4 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-semibold text-sm transition"
          >
            Grant Access
          </button>
        </form>
      </div>

      <div className="rounded-2xl bg-slate-900 border border-slate-800 overflow-x-auto">
        <div className="px-6 py-4 border-b border-slate-800">
          <h2 className="font-semibold text-white">Current &amp; Historical Shares</h2>
        </div>
        {shares.length === 0 ? (
          <div className="p-6 text-sm text-slate-400">
            This document has not been shared with anyone yet.
          </div>
        ) : (
          <table className="w-full text-left border-collapse text-sm">
            <thead>
              <tr className="border-b border-slate-800 text-xs uppercase tracking-wider text-slate-400">
                <th className="py-3 px-5">Recipient</th>
                <th className="py-3 px-5">Permission</th>
                <th className="py-3 px-5">Status</th>
                <th className="py-3 px-5">Granted</th>
                <th className="py-3 px-5 text-right">Controls</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800">
              {shares.map((s) => {
                const isRevoked = Boolean(s.revoked_at);
                return (
                  <tr key={s.id} className={isRevoked ? 'opacity-60' : ''}>
                    <td className="py-3 px-5">
                      <div className="text-white font-medium">{s.recipient_name}</div>
                      <div className="text-xs text-slate-400">{s.recipient_email}</div>
                    </td>
                    <td className="py-3 px-5">
                      {isRevoked ? (
                        <StatusBadge label={s.permission} />
                      ) : (
                        <select
                          value={s.permission}
                          onChange={(e) => handlePermissionChange(s.id, e.target.value)}
                          className="px-2.5 py-1 rounded-lg bg-slate-950 border border-slate-700 text-slate-200 text-xs"
                        >
                          <option value="view">view</option>
                          <option value="download">download</option>
                        </select>
                      )}
                    </td>
                    <td className="py-3 px-5">
                      {isRevoked ? (
                        <span className="px-2.5 py-0.5 rounded-full text-xs bg-rose-500/15 text-rose-300 border border-rose-500/30">
                          Revoked ({formatTimestamp(s.revoked_at)})
                        </span>
                      ) : (
                        <span className="px-2.5 py-0.5 rounded-full text-xs bg-emerald-500/15 text-emerald-300 border border-emerald-500/30">
                          Active
                        </span>
                      )}
                    </td>
                    <td className="py-3 px-5 text-slate-400 text-xs">
                      {formatTimestamp(s.created_at)}
                    </td>
                    <td className="py-3 px-5 text-right">
                      {!isRevoked && (
                        <button
                          onClick={() => handleRevoke(s.id, s.recipient_email)}
                          className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-rose-500/15 hover:bg-rose-500/25 text-rose-300 border border-rose-500/30 text-xs font-medium transition"
                        >
                          <Ban className="w-3.5 h-3.5" />
                          Revoke Immediately
                        </button>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
      </div>
    </div>
  );
}
