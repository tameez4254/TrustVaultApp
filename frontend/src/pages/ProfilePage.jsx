import React from 'react';
import { UserCheck, ShieldCheck } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { StatusBadge, formatTimestamp } from '../components/StatusBadge';

export function ProfilePage() {
  const { user } = useAuth();

  return (
    <div className="max-w-2xl mx-auto space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-white flex items-center gap-2">
          <UserCheck className="w-6 h-6 text-emerald-400" />
          Account Profile
        </h1>
        <p className="text-sm text-slate-400 mt-1">
          Identity verified directly from your server-side PostgreSQL session.
        </p>
      </div>

      <div className="p-6 rounded-2xl bg-slate-900 border border-slate-800 space-y-4">
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-sm">
          <div>
            <p className="text-xs uppercase text-slate-500">Full Name</p>
            <p className="text-white font-medium mt-1">{user.name}</p>
          </div>
          <div>
            <p className="text-xs uppercase text-slate-500">Email Address</p>
            <p className="text-white font-medium mt-1">{user.email}</p>
          </div>
          <div>
            <p className="text-xs uppercase text-slate-500">Server-Assigned Role</p>
            <div className="mt-1">
              <StatusBadge label={user.role} />
            </div>
          </div>
          <div>
            <p className="text-xs uppercase text-slate-500">Member Since</p>
            <p className="text-slate-300 mt-1">{formatTimestamp(user.created_at)}</p>
          </div>
        </div>

        <div className="pt-4 border-t border-slate-800 flex items-start gap-2.5 text-xs text-slate-400">
          <ShieldCheck className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
          <span>
            No authentication tokens or roles are stored in browser localStorage. Your session
            relies exclusively on an HTTP-only cookie and PostgreSQL session store.
          </span>
        </div>
      </div>
    </div>
  );
}
