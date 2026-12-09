import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { FileLock2, Share2, Trash2, Eye, UploadCloud } from 'lucide-react';
import api from '../api/client';
import { formatBytes, formatTimestamp } from '../components/StatusBadge';

export function MyDocumentsPage() {
  const [documents, setDocuments] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const loadDocs = async () => {
    setLoading(true);
    try {
      const res = await api.get('/documents/owned');
      setDocuments(res.data.documents);
    } catch (err) {
      setError(err.response?.data?.error || 'Failed to load owned documents.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadDocs();
  }, []);

  const handleDelete = async (docId, filename) => {
    if (!window.confirm(`Permanently delete "${filename}" and revoke all active shares?`)) return;
    try {
      await api.delete(`/documents/${docId}`);
      setDocuments((prev) => prev.filter((d) => d.id !== docId));
    } catch (err) {
      setError(err.response?.data?.error || 'Failed to delete document.');
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-white">My Documents</h1>
          <p className="text-sm text-slate-400 mt-1">
            Documents you own. Private by default until explicitly shared.
          </p>
        </div>
        <Link
          to="/upload"
          className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-semibold text-sm transition"
        >
          <UploadCloud className="w-4 h-4" />
          Upload New
        </Link>
      </div>

      {error && (
        <div className="p-4 rounded-xl bg-rose-500/10 border border-rose-500/30 text-rose-300 text-sm">
          {error}
        </div>
      )}

      {loading ? (
        <div className="text-slate-400">Loading your vault...</div>
      ) : documents.length === 0 ? (
        <div className="p-10 rounded-2xl bg-slate-900 border border-slate-800 text-center">
          <FileLock2 className="w-10 h-10 text-slate-500 mx-auto mb-3" />
          <p className="text-slate-300 font-medium">No documents uploaded yet</p>
          <p className="text-sm text-slate-500 mt-1">Upload a confidential file to get started.</p>
        </div>
      ) : (
        <div className="rounded-2xl bg-slate-900 border border-slate-800 overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-800 text-xs uppercase tracking-wider text-slate-400">
                <th className="py-3.5 px-5">Filename</th>
                <th className="py-3.5 px-5">Size</th>
                <th className="py-3.5 px-5">Sharing Status</th>
                <th className="py-3.5 px-5">Uploaded</th>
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
                  <td className="py-3.5 px-5 text-slate-400">{formatBytes(doc.file_size)}</td>
                  <td className="py-3.5 px-5">
                    {doc.active_share_count > 0 ? (
                      <span className="px-2.5 py-0.5 rounded-full text-xs bg-indigo-500/15 text-indigo-300 border border-indigo-500/30">
                        Shared ({doc.active_share_count})
                      </span>
                    ) : (
                      <span className="px-2.5 py-0.5 rounded-full text-xs bg-slate-800 text-slate-300 border border-slate-700">
                        Private
                      </span>
                    )}
                  </td>
                  <td className="py-3.5 px-5 text-slate-400">{formatTimestamp(doc.created_at)}</td>
                  <td className="py-3.5 px-5 text-right">
                    <div className="inline-flex items-center gap-2">
                      <Link
                        to={`/documents/${doc.id}`}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs transition"
                      >
                        <Eye className="w-3.5 h-3.5" />
                        Details
                      </Link>
                      <Link
                        to={`/documents/${doc.id}/shares`}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-indigo-500/15 hover:bg-indigo-500/25 text-indigo-300 border border-indigo-500/30 text-xs transition"
                      >
                        <Share2 className="w-3.5 h-3.5" />
                        Share / Revoke
                      </Link>
                      <button
                        onClick={() => handleDelete(doc.id, doc.original_filename)}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-rose-500/10 hover:bg-rose-500/20 text-rose-300 border border-rose-500/30 text-xs transition"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                        Delete
                      </button>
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
