'use client';

import React, { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { signIn } from 'next-auth/react';
import type { Subject, UserRole } from '@/types';
import { AdminCatalog } from '@/components/AdminCatalog';
import { INITIAL_SUBJECTS } from '@/data/mockData';

interface AdminUserRow {
  id: string;
  name: string;
  email: string;
  role: UserRole;
  disabled: boolean;
  createdAt: string;
}

interface AdminOverviewResponse {
  users?: AdminUserRow[];
  roleCounts?: Record<string, number>;
  statusCounts?: Record<string, number>;
}

interface MeResponse {
  role?: UserRole | null;
  name?: string | null;
}

export default function AdminPage() {
  const [loading, setLoading] = useState(true);
  const [role, setRole] = useState<UserRole | null>(null);
  const [userName, setUserName] = useState<string | null>(null);
  const [users, setUsers] = useState<AdminUserRow[]>([]);
  const [roleCounts, setRoleCounts] = useState<Record<string, number>>({});
  const [statusCounts, setStatusCounts] = useState<Record<string, number>>({});
  const [subjects, setSubjects] = useState<Subject[]>(INITIAL_SUBJECTS);
  const [savingUserId, setSavingUserId] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const loadAdminData = useCallback(async () => {
    try {
      const meRes = await fetch('/api/me', { cache: 'no-store' });
      const me: MeResponse = meRes.ok ? await meRes.json() : {};
      const resolvedRole = me.role ?? null;
      setRole(resolvedRole);
      setUserName(me.name ?? null);
      setErrorMessage(null);

      if (resolvedRole !== 'admin') {
        return;
      }

      const overviewRes = await fetch('/api/admin/overview', {
        cache: 'no-store',
      });
      if (!overviewRes.ok) {
        const err = await overviewRes.json().catch(() => ({}));
        setErrorMessage(err.error || 'Unable to load admin overview.');
        return;
      }

      const data: AdminOverviewResponse = await overviewRes.json();
      setUsers(data.users ?? []);
      setRoleCounts(data.roleCounts ?? {});
      setStatusCounts(data.statusCounts ?? {});
    } catch {
      setErrorMessage('Failed to load admin workspace.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void Promise.resolve().then(() => loadAdminData());
  }, [loadAdminData]);

  const handleRoleChange = async (userId: string, nextRole: UserRole) => {
    setSavingUserId(userId);
    setErrorMessage(null);
    try {
      const res = await fetch(`/api/admin/users/${userId}/role`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ role: nextRole }),
      });
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        setErrorMessage(err.error || 'Unable to update role.');
        return;
      }
      await loadAdminData();
    } finally {
      setSavingUserId(null);
    }
  };

  return (
    <div className="min-h-screen bg-slate-50">
      <header className="border-b border-slate-200 bg-white px-6 py-4">
        <div className="mx-auto flex max-w-7xl items-center justify-between">
          <div>
            <h1 className="text-xl font-bold text-slate-900">
              Admin Workspace
            </h1>
            <p className="text-xs text-slate-500">
              {userName ? `Signed in as ${userName} (${role})` : 'Administration'}
            </p>
          </div>
          <nav className="flex items-center gap-2">
            <Link
              href="/"
              className="rounded-lg border border-slate-200 px-3 py-1.5 text-sm font-medium text-slate-700 hover:bg-slate-50"
            >
              Course Catalog
            </Link>
            {role === 'admin' && (
              <Link
                href="/moderator"
                className="rounded-lg bg-purple-600 px-3 py-1.5 text-sm font-medium text-white hover:bg-purple-700"
              >
                Moderator Queue
              </Link>
            )}
          </nav>
        </div>
      </header>

      <main className="mx-auto max-w-7xl space-y-8 px-4 py-8 sm:px-6">
        {loading ? (
          <div className="rounded-2xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-500">
            Loading admin workspace...
          </div>
        ) : role !== 'admin' ? (
          <div className="mx-auto max-w-md rounded-2xl border border-slate-200 bg-white p-8 text-center shadow-xs">
            <h2 className="text-lg font-bold text-slate-900">
              Admin Access Required
            </h2>
            <p className="mt-2 text-sm text-slate-600">
              Only admin accounts can access this page.
            </p>
            <div className="mt-5 flex justify-center gap-3">
              {!role && (
                <button
                  type="button"
                  onClick={() => void signIn('google')}
                  className="rounded-xl bg-blue-600 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-700"
                >
                  Sign in with Google
                </button>
              )}
              <Link
                href="/"
                className="rounded-xl border border-slate-200 px-4 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50"
              >
                Back to Home
              </Link>
            </div>
          </div>
        ) : (
          <>
            {errorMessage && (
              <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
                {errorMessage}
              </div>
            )}

            <section className="grid grid-cols-2 gap-4 sm:grid-cols-4">
              <div className="rounded-2xl border border-slate-200 bg-white p-4">
                <p className="text-xs font-medium text-slate-500">Total Users</p>
                <p className="mt-1 text-2xl font-bold text-slate-900">
                  {users.length}
                </p>
              </div>
              <div className="rounded-2xl border border-slate-200 bg-white p-4">
                <p className="text-xs font-medium text-slate-500">Admins</p>
                <p className="mt-1 text-2xl font-bold text-slate-900">
                  {roleCounts.admin ?? 0}
                </p>
              </div>
              <div className="rounded-2xl border border-slate-200 bg-white p-4">
                <p className="text-xs font-medium text-slate-500">Moderators</p>
                <p className="mt-1 text-2xl font-bold text-purple-700">
                  {roleCounts.moderator ?? 0}
                </p>
              </div>
              <div className="rounded-2xl border border-slate-200 bg-white p-4">
                <p className="text-xs font-medium text-slate-500">
                  Pending Resources
                </p>
                <p className="mt-1 text-2xl font-bold text-amber-600">
                  {statusCounts.PND ?? 0}
                </p>
              </div>
            </section>

            <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white">
              <div className="border-b border-slate-200 px-6 py-4">
                <h2 className="text-base font-bold text-slate-900">
                  User Role Management
                </h2>
                <p className="text-xs text-slate-500">
                  Manage student, contributor, moderator, and admin roles.
                </p>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <thead className="bg-slate-50 text-xs uppercase text-slate-500">
                    <tr>
                      <th className="px-6 py-3">Name</th>
                      <th className="px-6 py-3">Email</th>
                      <th className="px-6 py-3">Role</th>
                      <th className="px-6 py-3">Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {users.map((u) => (
                      <tr key={u.id}>
                        <td className="px-6 py-3 font-medium text-slate-900">
                          {u.name}
                        </td>
                        <td className="px-6 py-3 text-slate-600">{u.email}</td>
                        <td className="px-6 py-3">
                          <select
                            aria-label={`Role for ${u.email}`}
                            value={u.role}
                            disabled={savingUserId === u.id}
                            onChange={(e) =>
                              void handleRoleChange(
                                u.id,
                                e.target.value as UserRole,
                              )
                            }
                            className="rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-xs font-medium text-slate-700"
                          >
                            <option value="student">student</option>
                            <option value="contributor">contributor</option>
                            <option value="moderator">moderator</option>
                            <option value="admin">admin</option>
                          </select>
                        </td>
                        <td className="px-6 py-3 text-xs">
                          {u.disabled ? (
                            <span className="rounded-full bg-red-100 px-2 py-0.5 font-semibold text-red-700">
                              Disabled
                            </span>
                          ) : (
                            <span className="rounded-full bg-emerald-100 px-2 py-0.5 font-semibold text-emerald-700">
                              Active
                            </span>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>

            <AdminCatalog
              subjects={subjects}
              onAddSubject={(subj) => setSubjects((prev) => [...prev, subj])}
              onDeleteSubject={(id) =>
                setSubjects((prev) => prev.filter((s) => s.id !== id))
              }
            />
          </>
        )}
      </main>
    </div>
  );
}
