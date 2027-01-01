'use client';

import React, { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { signIn } from 'next-auth/react';
import type { Subject, UserRole } from '@/types';
import { useTheme } from '@/lib/use-theme';
import { Navbar } from '@/components/Navbar';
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
  const router = useRouter();
  const [theme, toggleTheme] = useTheme();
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
    <div className="min-h-screen flex flex-col bg-[var(--bg-page)] text-[var(--text-main)] selection:bg-[var(--accent-primary)] selection:text-[var(--accent-primary-text)] transition-colors">
      <Navbar
        currentRole={role}
        currentUserName={userName}
        activeTab="admin"
        onTabChange={() => router.push('/')}
        pendingReviewCount={statusCounts.PND ?? 0}
        theme={theme}
        onToggleTheme={toggleTheme}
        isSubpage
      />

      <main className="mx-auto w-full max-w-7xl flex-1 space-y-8 px-4 py-8 sm:px-6">
        {loading ? (
          <div className="mic-window rounded-2xl p-8 text-center font-mono text-sm text-[var(--text-sub)]">
            Loading admin workspace...
          </div>
        ) : role !== 'admin' ? (
          <div className="mic-window mx-auto max-w-md rounded-2xl p-8 text-center">
            <h2 className="text-lg font-bold text-[var(--text-main)]">
              Admin Access Required
            </h2>
            <p className="mt-2 text-sm text-[var(--text-sub)]">
              Only admin accounts can access this page.
            </p>
            <div className="mt-5 flex justify-center gap-3">
              {!role && (
                <button
                  type="button"
                  onClick={() => void signIn('google')}
                  className="mic-btn-tactile rounded-lg bg-[var(--accent-primary)] px-4 py-2 font-mono text-xs font-extrabold text-[var(--accent-primary-text)] cursor-pointer"
                >
                  Sign in with Google
                </button>
              )}
              <Link
                href="/"
                className="mic-btn-tactile rounded-lg bg-[var(--bg-elevated)] px-4 py-2 font-mono text-xs font-extrabold text-[var(--text-main)]"
              >
                Back to Home
              </Link>
            </div>
          </div>
        ) : (
          <>
            {errorMessage && (
              <div className="rounded-xl border-2 border-[#F97316] bg-[#F97316]/10 px-4 py-3 text-sm font-semibold text-[#F97316]">
                {errorMessage}
              </div>
            )}

            <section className="grid grid-cols-2 gap-4 sm:grid-cols-4">
              <div className="mic-window rounded-2xl p-4">
                <p className="font-mono text-xs font-bold text-[var(--text-sub)]">
                  Total Users
                </p>
                <p className="mt-1 text-2xl font-bold text-[var(--text-main)]">
                  {users.length}
                </p>
              </div>
              <div className="mic-window rounded-2xl p-4">
                <p className="font-mono text-xs font-bold text-[var(--text-sub)]">
                  Admins
                </p>
                <p className="mt-1 text-2xl font-bold text-[var(--accent-primary)]">
                  {roleCounts.admin ?? 0}
                </p>
              </div>
              <div className="mic-window rounded-2xl p-4">
                <p className="font-mono text-xs font-bold text-[var(--text-sub)]">
                  Moderators
                </p>
                <p className="mt-1 text-2xl font-bold text-[#8B5CF6]">
                  {roleCounts.moderator ?? 0}
                </p>
              </div>
              <div className="mic-window rounded-2xl p-4">
                <p className="font-mono text-xs font-bold text-[var(--text-sub)]">
                  Pending Resources
                </p>
                <p className="mt-1 text-2xl font-bold text-[#FACC15]">
                  {statusCounts.PND ?? 0}
                </p>
              </div>
            </section>

            <section className="mic-window overflow-hidden rounded-2xl">
              <div className="border-b-2 border-[var(--border-main)] bg-[var(--bg-elevated)] px-6 py-4">
                <h2 className="text-base font-bold text-[var(--text-main)]">
                  User Role Management
                </h2>
                <p className="text-xs text-[var(--text-sub)]">
                  Manage student, contributor, moderator, and admin roles.
                </p>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <thead className="bg-[var(--bg-elevated)] font-mono text-xs uppercase text-[var(--text-sub)] border-b border-[var(--border-main)]/40">
                    <tr>
                      <th className="px-6 py-3">Name</th>
                      <th className="px-6 py-3">Email</th>
                      <th className="px-6 py-3">Role</th>
                      <th className="px-6 py-3">Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[var(--border-main)]/30">
                    {users.map((u) => (
                      <tr key={u.id} className="hover:bg-[var(--bg-elevated)]/60">
                        <td className="px-6 py-3 font-medium text-[var(--text-main)]">
                          {u.name}
                        </td>
                        <td className="px-6 py-3 font-mono text-xs text-[var(--text-sub)]">
                          {u.email}
                        </td>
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
                            className="rounded-lg border-2 border-[var(--border-main)]/60 bg-[var(--bg-elevated)] px-2.5 py-1 font-mono text-xs font-bold text-[var(--text-main)] cursor-pointer"
                          >
                            <option value="student">student</option>
                            <option value="contributor">contributor</option>
                            <option value="moderator">moderator</option>
                            <option value="admin">admin</option>
                          </select>
                        </td>
                        <td className="px-6 py-3 font-mono text-xs">
                          {u.disabled ? (
                            <span className="rounded-md border border-[#F97316]/50 bg-[#F97316]/15 px-2 py-0.5 font-extrabold text-[#F97316]">
                              Disabled
                            </span>
                          ) : (
                            <span className="rounded-md border border-[#22C55E]/50 bg-[#22C55E]/15 px-2 py-0.5 font-extrabold text-[#22C55E]">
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
