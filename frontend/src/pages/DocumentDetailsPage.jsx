import React, { useEffect, useState } from 'react';
import { useParams, Link } from 'react-router-dom';
import { Eye, Download, Share2, ShieldAlert, ArrowLeft, ScrollText } from 'lucide-react';
import api from '../api/client';
import { StatusBadge, formatBytes, formatTimestamp } from '../components/StatusBadge';

export function DocumentDetailsPage() {
  const { id } = useParams();
  const [doc, setDoc] = useState(null);
  const [previewUrl, setPreviewUrl] = useState(null);
  const [previewText, setPreviewText] = useState(null);
  const [docAudit, setDocAudit] = useState([]);
  const [loading, setLoading] = useState(true);
  const [previewing, setPreviewing] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    let mounted = true;
    setLoading(true);
    setError('');

    api
      .get(`/documents/${id}`)
      .then(async (res) => {
        if (!mounted) return;
        const documentData = res.data.document;
        setDoc(documentData);

        if (documentData.permission === 'owner') {
          try {
            const auditRes = await api.get(`/documents/${id}/audit`);
            if (mounted) setDocAudit(auditRes.data.logs);
          } catch {
            // Non-blocking
          }
        }
      })
      .catch((err) => {
        if (mounted) {
          setError(err.response?.data?.error || 'Unable to access document.');
        }
      })
      .finally(() => {
        if (mounted) setLoading(false);
      });

    return () => {
      mounted = false;
    };
  }, [id]);

  useEffect(() => {
    return () => {
      if (previewUrl) URL.revokeObjectURL(previewUrl);
    };
  }, [previewUrl]);

  const handleViewPreview = async () => {
    setPreviewing(true);
    setError('');
    try {
      const res = await api.get(`/documents/${id}/view`, { responseType: 'blob' });
      const blob = res.data;
      if (previewUrl) URL.revokeObjectURL(previewUrl);

      if (doc.mime_type.startsWith('text/')) {
        const text = await blob.text();
        setPreviewText(text);
        setPreviewUrl(null);
      } else {
        setPreviewText(null);
        setPreviewUrl(URL.createObjectURL(blob));
      }
    } catch (err) {
      setError(err.response?.data?.error || 'Access denied when viewing document.');
    } finally {
      setPreviewing(false);
    }
  };

  const handleDownload = async () => {
    setError('');
    try {
      const res = await api.get(`/documents/${id}/download`, { responseType: 'blob' });
      const url = URL.createObjectURL(res.data);
      const a = document.createElement('a');
      a.href = url;
      a.download = doc.original_filename;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
    } catch (err) {
      setError(err.response?.data?.error || 'Download rejected by server authorization.');
    }
  };

  if (loading) return <div className="text-slate-400">Verifying authorization...</div>;

  if (error && !doc) {
    return (
      <div className="max-w-xl mx-auto p-6 rounded-2xl bg-rose-500/10 border border-rose-500/30 text-rose-200 space-y-3">
        <div className="flex items-center gap-2 font-semibold">
          <ShieldAlert className="w-5 h-5" />
          Access Denied or Document Unavailable
        </div>
        <p className="text-sm text-rose-300">{error}</p>
        <Link to="/dashboard" className="inline-flex items-center gap-1 text-sm text-white underline">
          <ArrowLeft className="w-4 h-4" /> Return to Dashboard
        </Link>
      </div>
    );
  }

  const canDownload = doc.permission === 'owner' || doc.permission === 'download';

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-white break-all">{doc.original_filename}</h1>
          <div className="flex flex-wrap items-center gap-3 mt-2 text-xs text-slate-400">
            <StatusBadge label={doc.permission} />
            <span>Owner: {doc.owner_name} ({doc.owner_email})</span>
            <span>Size: {formatBytes(doc.file_size)}</span>
            <span>Uploaded: {formatTimestamp(doc.created_at)}</span>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            onClick={handleViewPreview}
            disabled={previewing}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-cyan-500/15 hover:bg-cyan-500/25 text-cyan-300 border border-cyan-500/30 text-sm font-medium transition"
          >
            <Eye className="w-4 h-4" />
            {previewing ? 'Streaming...' : 'Secure Preview'}
          </button>

          {canDownload && (
            <button
              onClick={handleDownload}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 text-sm font-semibold transition"
            >
              <Download className="w-4 h-4" />
              Download
            </button>
          )}

          {doc.permission === 'owner' && (
            <Link
              to={`/documents/${doc.id}/shares`}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-indigo-500/15 hover:bg-indigo-500/25 text-indigo-300 border border-indigo-500/30 text-sm font-medium transition"
            >
              <Share2 className="w-4 h-4" />
              Manage Sharing
            </Link>
          )}
        </div>
      </div>

      {error && (
        <div className="p-4 rounded-xl bg-rose-500/10 border border-rose-500/30 text-rose-300 text-sm">
          {error}
        </div>
      )}

      <div className="p-5 rounded-2xl bg-slate-900 border border-slate-800 text-xs text-slate-400 space-y-1">
        <div>
          <strong className="text-slate-200">MIME Type:</strong> {doc.mime_type}
        </div>
        <div className="break-all">
          <strong className="text-slate-200">SHA-256 Checksum:</strong> {doc.sha256_checksum}
        </div>
      </div>

      {previewText !== null && (
        <div className="p-6 rounded-2xl bg-slate-900 border border-slate-800">
          <h2 className="text-sm font-semibold text-slate-300 mb-3">Secure Text Preview</h2>
          <pre className="p-4 rounded-xl bg-slate-950 border border-slate-800 text-slate-200 text-sm overflow-x-auto whitespace-pre-wrap">
            {previewText}
          </pre>
        </div>
      )}

      {previewUrl && (
        <div className="p-6 rounded-2xl bg-slate-900 border border-slate-800">
          <h2 className="text-sm font-semibold text-slate-300 mb-3">Secure Document Preview</h2>
          {doc.mime_type.startsWith('image/') ? (
            <img
              src={previewUrl}
              alt={doc.original_filename}
              className="max-h-[600px] rounded-xl border border-slate-800 mx-auto"
            />
          ) : doc.mime_type === 'application/pdf' ? (
            <iframe
              title={doc.original_filename}
              src={previewUrl}
              className="w-full h-[650px] rounded-xl border border-slate-800 bg-white"
            />
          ) : (
            <p className="text-sm text-slate-400">
              Inline browser preview is not supported for this binary format.
              {canDownload ? ' Use the Download button above.' : ' You have view-only permission.'}
            </p>
          )}
        </div>
      )}

      {doc.permission === 'owner' && (
        <div className="rounded-2xl bg-slate-900 border border-slate-800 overflow-hidden">
          <div className="px-6 py-4 border-b border-slate-800 flex items-center gap-2">
            <ScrollText className="w-4 h-4 text-emerald-400" />
            <h2 className="font-semibold text-white">Document Audit History</h2>
          </div>
          {docAudit.length === 0 ? (
            <div className="p-6 text-sm text-slate-400">No audit entries for this document.</div>
          ) : (
            <div className="divide-y divide-slate-800 text-sm">
              {docAudit.map((entry) => (
                <div key={entry.id} className="px-6 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                  <div className="flex items-center gap-3">
                    <StatusBadge label={entry.action} />
                    <span className="text-slate-300">{entry.actor_email}</span>
                  </div>
                  <span className="text-xs text-slate-400">{formatTimestamp(entry.timestamp)}</span>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
