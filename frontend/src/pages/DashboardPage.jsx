import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { FileLock2, Share2, Inbox, UploadCloud, ScrollText } from 'lucide-react';
import api from '../api/client';
import { StatusBadge, formatTimestamp } from '../components/StatusBadge';

export function DashboardPage() {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    api
      .get('/documents/dashboard')
      .then((res) => setData(res.data))
      .catch((err) => setError(err.response?.data?.error || 'Failed to load dashboard.'))
      .finally(() => setLoading(false));
  }, []);

  if (loading) {
    return <div className="text-slate-400">Loading dashboard...</div>;
  }

  if (error) {
    return <div className="p-4 rounded-xl bg-rose-500/10 border border-rose-500/30 text-rose-300">{error}</div>;
  }

  const { stats, recentActivity } = data;

  return (
    <div className="space-y-8">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-white">Security Dashboard</h1>
          <p className="text-sm text-slate-400 mt-1">
            Overview of your private documents, active shares, and recent audit activity.
          </p>
        </div>
        <Link
          to="/upload"
          className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-semibold text-sm transition"
        >
          <UploadCloud className="w-4 h-4" />
          Upload Confidential Document
        </Link>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-5">
        <Link
          to="/documents"
          className="p-6 rounded-2xl bg-slate-900 border border-slate-800 hover:border-emerald-500/40 transition"
        >
          <div className="flex items-center justify-between">
            <span className="text-sm font-medium text-slate-400">Total Uploaded Documents</span>
            <FileLock2 className="w-5 h-5 text-emerald-400" />
          </div>
          <p className="mt-3 text-3xl font-bold text-white">{stats.ownedCount}</p>
        </Link>

        <Link
          to="/documents"
          className="p-6 rounded-2xl bg-slate-900 border border-slate-800 hover:border-indigo-500/40 transition"
        >
          <div className="flex items-center justify-between">
            <span className="text-sm font-medium text-slate-400">Documents Shared By Me</span>
            <Share2 className="w-5 h-5 text-indigo-400" />
          </div>
          <p className="mt-3 text-3xl font-bold text-white">{stats.sharedByMeCount}</p>
        </Link>

        <Link
          to="/shared"
          className="p-6 rounded-2xl bg-slate-900 border border-slate-800 hover:border-cyan-500/40 transition"
        >
          <div className="flex items-center justify-between">
            <span className="text-sm font-medium text-slate-400">Shared With Me</span>
            <Inbox className="w-5 h-5 text-cyan-400" />
          </div>
          <p className="mt-3 text-3xl font-bold text-white">{stats.sharedWithMeCount}</p>
        </Link>
      </div>

      <div className="rounded-2xl bg-slate-900 border border-slate-800 overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-800 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <ScrollText className="w-4 h-4 text-emerald-400" />
            <h2 className="font-semibold text-white">Recent Audit Activity</h2>
          </div>
          <Link to="/audit" className="text-xs text-emerald-400 hover:text-emerald-300 font-medium">
            View Full Audit Trail
          </Link>
        </div>

        {recentActivity.length === 0 ? (
          <div className="p-6 text-sm text-slate-400">No audit activity recorded yet.</div>
        ) : (
          <div className="divide-y divide-slate-800">
            {recentActivity.map((entry) => (
              <div key={entry.id} className="px-6 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <div className="flex items-center gap-3">
                  <StatusBadge label={entry.action} />
                  <div>
                    <p className="text-sm text-slate-200">
                      {entry.document_filename || 'Authentication Event'}
                    </p>
                    <p className="text-xs text-slate-400">Actor: {entry.actor_email}</p>
                  </div>
                </div>
                <span className="text-xs text-slate-400">{formatTimestamp(entry.timestamp)}</span>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
