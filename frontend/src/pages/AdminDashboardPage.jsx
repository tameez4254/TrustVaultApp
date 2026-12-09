import React, { useEffect, useState } from 'react';
import { ShieldAlert, Users, FileLock2, Share2, ScrollText } from 'lucide-react';
import api from '../api/client';
import { StatusBadge, formatTimestamp } from '../components/StatusBadge';

export function AdminDashboardPage() {
  const [overview, setOverview] = useState(null);
  const [auditLogs, setAuditLogs] = useState([]);
  const [users, setUsers] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    Promise.all([api.get('/admin/overview'), api.get('/admin/audit'), api.get('/admin/users')])
      .then(([ovRes, audRes, usrRes]) => {
        setOverview(ovRes.data.overview);
        setAuditLogs(audRes.data.logs);
        setUsers(usrRes.data.users);
      })
      .catch((err) => setError(err.response?.data?.error || 'Admin access required.'))
      .finally(() => setLoading(false));
  }, []);

  if (loading) return <div className="text-slate-400">Loading admin governance panel...</div>;
  if (error) {
    return (
      <div className="p-4 rounded-xl bg-rose-500/10 border border-rose-500/30 text-rose-300 text-sm">
        {error}
      </div>
    );
  }

  return (
    <div className="space-y-8">
      <div>
        <h1 className="text-2xl font-bold text-white flex items-center gap-2">
          <ShieldAlert className="w-6 h-6 text-purple-400" />
          Administrator Governance Console
        </h1>
        <p className="text-sm text-slate-400 mt-1">
          System-wide audit visibility and account governance (confidential document contents remain private unless explicitly shared).
        </p>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-4 gap-4">
        <div className="p-5 rounded-2xl bg-slate-900 border border-slate-800">
          <div className="flex justify-between text-slate-400 text-xs">
            <span>Total Users</span>
            <Users className="w-4 h-4 text-sky-400" />
          </div>
          <p className="text-2xl font-bold text-white mt-2">{overview.totalUsers}</p>
        </div>
        <div className="p-5 rounded-2xl bg-slate-900 border border-slate-800">
          <div className="flex justify-between text-slate-400 text-xs">
            <span>Active Documents</span>
            <FileLock2 className="w-4 h-4 text-emerald-400" />
          </div>
          <p className="text-2xl font-bold text-white mt-2">{overview.totalActiveDocuments}</p>
        </div>
        <div className="p-5 rounded-2xl bg-slate-900 border border-slate-800">
          <div className="flex justify-between text-slate-400 text-xs">
            <span>Active Shares</span>
            <Share2 className="w-4 h-4 text-indigo-400" />
          </div>
          <p className="text-2xl font-bold text-white mt-2">{overview.totalActiveShares}</p>
        </div>
        <div className="p-5 rounded-2xl bg-slate-900 border border-slate-800">
          <div className="flex justify-between text-slate-400 text-xs">
            <span>Audit Entries</span>
            <ScrollText className="w-4 h-4 text-amber-400" />
          </div>
          <p className="text-2xl font-bold text-white mt-2">{overview.totalAuditEntries}</p>
        </div>
      </div>

      <div className="rounded-2xl bg-slate-900 border border-slate-800 overflow-x-auto">
        <div className="px-6 py-4 border-b border-slate-800">
          <h2 className="font-semibold text-white">Registered Accounts</h2>
        </div>
        <table className="w-full text-left border-collapse text-sm">
          <thead>
            <tr className="border-b border-slate-800 text-xs uppercase tracking-wider text-slate-400">
              <th className="py-3 px-5">Name</th>
              <th className="py-3 px-5">Email</th>
              <th className="py-3 px-5">Role</th>
              <th className="py-3 px-5">Created</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-800">
            {users.map((u) => (
              <tr key={u.id}>
                <td className="py-3 px-5 text-white font-medium">{u.name}</td>
                <td className="py-3 px-5 text-slate-300">{u.email}</td>
                <td className="py-3 px-5">
                  <StatusBadge label={u.role} />
                </td>
                <td className="py-3 px-5 text-slate-400 text-xs">{formatTimestamp(u.created_at)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <div className="rounded-2xl bg-slate-900 border border-slate-800 overflow-x-auto">
        <div className="px-6 py-4 border-b border-slate-800">
          <h2 className="font-semibold text-white">Global System Audit Trail</h2>
        </div>
        <table className="w-full text-left border-collapse text-sm">
          <thead>
            <tr className="border-b border-slate-800 text-xs uppercase tracking-wider text-slate-400">
              <th className="py-3 px-5">Seq #</th>
              <th className="py-3 px-5">Action</th>
              <th className="py-3 px-5">Actor</th>
              <th className="py-3 px-5">Document</th>
              <th className="py-3 px-5">Timestamp</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-800">
            {auditLogs.map((entry) => (
              <tr key={entry.id}>
                <td className="py-3 px-5 font-mono text-xs text-slate-400">#{entry.id}</td>
                <td className="py-3 px-5">
                  <StatusBadge label={entry.action} />
                </td>
                <td className="py-3 px-5 text-slate-200">{entry.actor_email}</td>
                <td className="py-3 px-5 text-slate-300">
                  {entry.document_filename || 'Session Event'}
                </td>
                <td className="py-3 px-5 text-slate-400 text-xs">
                  {formatTimestamp(entry.timestamp)}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
