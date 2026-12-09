import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Inbox, Eye, Download } from 'lucide-react';
import api from '../api/client';
import { StatusBadge, formatBytes, formatTimestamp } from '../components/StatusBadge';

export function SharedWithMePage() {
  const [documents, setDocuments] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    api
      .get('/documents/shared')
      .then((res) => setDocuments(res.data.documents))
      .catch((err) => setError(err.response?.data?.error || 'Failed to load shared documents.'))
      .finally(() => setLoading(false));
  }, []);

  const handleDownload = async (doc) => {
    try {
      const res = await api.get(`/documents/${doc.id}/download`, { responseType: 'blob' });
      const url = URL.createObjectURL(res.data);
      const a = document.createElement('a');
      a.href = url;
      a.download = doc.original_filename;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
    } catch (err) {
      setError(err.response?.data?.error || 'Download rejected by server.');
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-white">Shared With Me</h1>
        <p className="text-sm text-slate-400 mt-1">
          Documents actively shared with your account. Revoked documents disappear immediately.
        </p>
      </div>

      {error && (
        <div className="p-4 rounded-xl bg-rose-500/10 border border-rose-500/30 text-rose-300 text-sm">
          {error}
        </div>
      )}

      {loading ? (
        <div className="text-slate-400">Loading shared documents...</div>
      ) : documents.length === 0 ? (
        <div className="p-10 rounded-2xl bg-slate-900 border border-slate-800 text-center">
          <Inbox className="w-10 h-10 text-slate-500 mx-auto mb-3" />
          <p className="text-slate-300 font-medium">No documents currently shared with you</p>
          <p className="text-sm text-slate-500 mt-1">
            When an owner grants you access, the document will appear here.
          </p>
        </div>
      ) : (
        <div className="rounded-2xl bg-slate-900 border border-slate-800 overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-800 text-xs uppercase tracking-wider text-slate-400">
                <th className="py-3.5 px-5">Filename</th>
                <th className="py-3.5 px-5">Owner</th>
                <th className="py-3.5 px-5">Permission</th>
                <th className="py-3.5 px-5">Size</th>
                <th className="py-3.5 px-5">Shared At</th>
                <th className="py-3.5 px-5 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800 text-sm">
              {documents.map((doc) => (
                <tr key={doc.id} className="hover:bg-slate-800/40">
                  <td className="py-3.5 px-5 font-medium text-white">
                    <Link to={`/documents/${doc.id}`} className="hover:text-emerald-400 transition">
                      {doc.original_filename}
                    </Link>
                  </td>
                  <td className="py-3.5 px-5 text-slate-300">
                    <div>{doc.owner_name}</div>
                    <div className="text-xs text-slate-500">{doc.owner_email}</div>
                  </td>
                  <td className="py-3.5 px-5">
                    <StatusBadge label={doc.permission} />
                  </td>
                  <td className="py-3.5 px-5 text-slate-400">{formatBytes(doc.file_size)}</td>
                  <td className="py-3.5 px-5 text-slate-400">{formatTimestamp(doc.shared_at)}</td>
                  <td className="py-3.5 px-5 text-right">
                    <div className="inline-flex items-center gap-2">
                      <Link
                        to={`/documents/${doc.id}`}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs transition"
                      >
                        <Eye className="w-3.5 h-3.5" />
                        View
                      </Link>
                      {doc.permission === 'download' && (
                        <button
                          onClick={() => handleDownload(doc)}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-emerald-500/15 hover:bg-emerald-500/25 text-emerald-300 border border-emerald-500/30 text-xs transition"
                        >
                          <Download className="w-3.5 h-3.5" />
                          Download
                        </button>
                      )}
                    </div>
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
