import React from 'react';

const ACTION_COLORS = {
  LOGIN_SUCCESS: 'bg-sky-500/15 text-sky-300 border-sky-500/30',
  DOCUMENT_UPLOAD: 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30',
  DOCUMENT_SHARE: 'bg-indigo-500/15 text-indigo-300 border-indigo-500/30',
  SHARE_PERMISSION_CHANGE: 'bg-amber-500/15 text-amber-300 border-amber-500/30',
  SHARE_REVOKE: 'bg-rose-500/15 text-rose-300 border-rose-500/30',
  DOCUMENT_VIEW: 'bg-cyan-500/15 text-cyan-300 border-cyan-500/30',
  DOCUMENT_DOWNLOAD: 'bg-violet-500/15 text-violet-300 border-violet-500/30',
  DOCUMENT_DELETE: 'bg-red-500/15 text-red-300 border-red-500/30',
  view: 'bg-cyan-500/15 text-cyan-300 border-cyan-500/30',
  download: 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30',
  owner: 'bg-amber-500/15 text-amber-300 border-amber-500/30',
  admin: 'bg-purple-500/15 text-purple-300 border-purple-500/30',
  user: 'bg-slate-500/15 text-slate-300 border-slate-500/30',
};

export function StatusBadge({ label }) {
  const cls = ACTION_COLORS[label] || 'bg-slate-700/50 text-slate-200 border-slate-600';
  return (
    <span className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium border ${cls}`}>
      {label}
    </span>
  );
}

export function formatBytes(bytes) {
  if (!bytes || bytes === 0) return '0 B';
  const units = ['B', 'KB', 'MB', 'GB'];
  const idx = Math.min(Math.floor(Math.log(bytes) / Math.log(1024)), units.length - 1);
  return `${(bytes / 1024 ** idx).toFixed(idx === 0 ? 0 : 1)} ${units[idx]}`;
}

export function formatTimestamp(ts) {
  if (!ts) return '—';
  return new Date(ts).toLocaleString();
}
