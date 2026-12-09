import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { UploadCloud, Lock, AlertCircle, CheckCircle2 } from 'lucide-react';
import api from '../api/client';

export function UploadDocumentPage() {
  const navigate = useNavigate();
  const [file, setFile] = useState(null);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!file) {
      setError('Please select a file to upload.');
      return;
    }

    setError('');
    setSuccess('');
    setUploading(true);

    try {
      const formData = new FormData();
      formData.append('file', file);

      const res = await api.post('/documents', formData, {
        headers: { 'Content-Type': 'multipart/form-data' },
      });

      setSuccess(`"${res.data.document.original_filename}" uploaded securely to private vault.`);
      setTimeout(() => navigate(`/documents/${res.data.document.id}`), 800);
    } catch (err) {
      setError(err.response?.data?.error || 'Upload failed.');
    } finally {
      setUploading(false);
    }
  };

  return (
    <div className="max-w-2xl mx-auto space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-white">Upload Confidential Document</h1>
        <p className="text-sm text-slate-400 mt-1">
          Uploaded files remain private by default and are stored in a non-public Supabase Storage bucket.
        </p>
      </div>

      <div className="p-6 rounded-2xl bg-slate-900 border border-slate-800 space-y-5">
        <div className="p-3.5 rounded-xl bg-emerald-500/10 border border-emerald-500/25 text-emerald-300 text-xs flex items-start gap-2.5">
          <Lock className="w-4 h-4 mt-0.5 shrink-0" />
          <span>
            Allowed formats: <strong>.pdf, .png, .jpg, .jpeg, .txt, .csv, .docx</strong> (max 10 MB).
            Server-side validation checks both MIME type and binary file signatures.
          </span>
        </div>

        {error && (
          <div className="p-3 rounded-lg bg-rose-500/10 border border-rose-500/30 text-rose-300 text-sm flex items-start gap-2">
            <AlertCircle className="w-4 h-4 mt-0.5 shrink-0" />
            <span>{error}</span>
          </div>
        )}

        {success && (
          <div className="p-3 rounded-lg bg-emerald-500/10 border border-emerald-500/30 text-emerald-300 text-sm flex items-start gap-2">
            <CheckCircle2 className="w-4 h-4 mt-0.5 shrink-0" />
            <span>{success}</span>
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-5">
          <label className="flex flex-col items-center justify-center border-2 border-dashed border-slate-700 hover:border-emerald-500/60 rounded-xl p-8 cursor-pointer bg-slate-950/60 transition">
            <UploadCloud className="w-10 h-10 text-emerald-400 mb-3" />
            <span className="text-sm font-medium text-white">
              {file ? file.name : 'Click to select a confidential file'}
            </span>
            <span className="text-xs text-slate-400 mt-1">
              {file ? `${(file.size / 1024).toFixed(1)} KB selected` : 'Private by default — no public links generated'}
            </span>
            <input
              type="file"
              accept=".pdf,.png,.jpg,.jpeg,.txt,.csv,.docx"
              onChange={(e) => setFile(e.target.files?.[0] || null)}
              className="hidden"
            />
          </label>

          <button
            type="submit"
            disabled={uploading || !file}
            className="w-full py-2.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 disabled:opacity-50 text-slate-950 font-semibold transition"
          >
            {uploading ? 'Encrypting & Uploading...' : 'Upload to Private Vault'}
          </button>
        </form>
      </div>
    </div>
  );
}
