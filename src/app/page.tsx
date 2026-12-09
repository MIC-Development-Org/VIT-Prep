'use client';

import React, { useState, useEffect, useCallback, useMemo } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import {
  UserRole,
  Subject,
  Resource,
  ModerationLog,
  UserReport,
  ThemeMode,
} from '@/types';
import {
  INITIAL_SUBJECTS,
  INITIAL_RESOURCES,
  INITIAL_MODERATION_LOGS,
} from '@/data/mockData';
import { Navbar } from '@/components/Navbar';
import { SemesterSelector } from '@/components/SemesterSelector';
import { SubjectView } from '@/components/SubjectView';
import { ResourcePreviewModal } from '@/components/ResourcePreviewModal';
import { UploadModal } from '@/components/UploadModal';
import { ReportModal } from '@/components/ReportModal';
import { ContributorDashboard } from '@/components/ContributorDashboard';
import { ModeratorQueue } from '@/components/ModeratorQueue';
import { AdminCatalog } from '@/components/AdminCatalog';

export default function VITPrepVaultPage() {
  const [role, setRole] = useState<UserRole>('student');
  const [activeStudentTab, setActiveStudentTab] = useState<'browse' | 'my-uploads'>('browse');
  const [theme, setTheme] = useState<ThemeMode>('dark');
  const [searchQuery, setSearchQuery] = useState('');

  const [subjects, setSubjects] = useState<Subject[]>(INITIAL_SUBJECTS);
  const [resources, setResources] = useState<Resource[]>(INITIAL_RESOURCES);
  const [moderationLogs, setModerationLogs] = useState<ModerationLog[]>(INITIAL_MODERATION_LOGS);
  const [reports, setReports] = useState<UserReport[]>([]);

  const [selectedSubject, setSelectedSubject] = useState<Subject | null>(null);
  const [previewResource, setPreviewResource] = useState<Resource | null>(null);
  const [reportTargetResource, setReportTargetResource] = useState<Resource | null>(null);

  const [isUploadModalOpen, setIsUploadModalOpen] = useState(false);
  const [uploadInitSubjectId, setUploadInitSubjectId] = useState<string | undefined>(undefined);
  const [uploadInitModule, setUploadInitModule] = useState<number | undefined>(undefined);

  const [toastMessage, setToastMessage] = useState<string | null>(null);

  const [isQuickJumpOpen, setIsQuickJumpOpen] = useState(false);
  const [quickJumpQuery, setQuickJumpQuery] = useState('');

  const [pinnedIds, setPinnedIds] = useState<string[]>([]);
  const [recentIds, setRecentIds] = useState<string[]>([]);

  useEffect(() => {
    try {
      const savedPins = localStorage.getItem('vitprep_pinned_subjects');
      if (savedPins) setPinnedIds(JSON.parse(savedPins));
      const savedRecents = localStorage.getItem('vitprep_recent_subjects');
      if (savedRecents) setRecentIds(JSON.parse(savedRecents));
      const savedTheme = localStorage.getItem('vitprep_theme') as ThemeMode | null;
      if (savedTheme === 'light' || savedTheme === 'dark') {
        setTheme(savedTheme);
        document.documentElement.setAttribute('data-theme', savedTheme);
      } else {
        document.documentElement.setAttribute('data-theme', 'dark');
      }
    } catch {
      // Ignore storage failures
    }
  }, []);

  const handleToggleTheme = () => {
    const nextTheme: ThemeMode = theme === 'dark' ? 'light' : 'dark';
    setTheme(nextTheme);
    document.documentElement.setAttribute('data-theme', nextTheme);
    try {
      localStorage.setItem('vitprep_theme', nextTheme);
    } catch {
      // Ignore storage failures
    }
  };

  const handleToggleBookmark = (subjectId: string, e: React.MouseEvent) => {
    e.stopPropagation();
    setPinnedIds((prev) => {
      const next = prev.includes(subjectId)
        ? prev.filter((id) => id !== subjectId)
        : [subjectId, ...prev];
      try {
        localStorage.setItem('vitprep_pinned_subjects', JSON.stringify(next));
      } catch {
        // Ignore storage failures
      }
      return next;
    });
  };

  const handleClearRecent = () => {
    setRecentIds([]);
    try {
      localStorage.removeItem('vitprep_recent_subjects');
    } catch {
      // Ignore storage failures
    }
  };

  const handleSelectSubject = useCallback((subject: Subject) => {
    setSelectedSubject(subject);
    setRecentIds((prev) => {
      const next = [subject.id, ...prev.filter((id) => id !== subject.id)].slice(0, 4);
      try {
        localStorage.setItem('vitprep_recent_subjects', JSON.stringify(next));
      } catch {
        // Ignore storage failures
      }
      return next;
    });
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }, []);

  const recentSubjects = useMemo(() => {
    return recentIds
      .map((id) => subjects.find((s) => s.id === id))
      .filter((s): s is Subject => Boolean(s));
  }, [recentIds, subjects]);

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setIsQuickJumpOpen((prev) => !prev);
      } else if (e.key === 'Escape') {
        setIsQuickJumpOpen(false);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, []);

  const showToast = (msg: string) => {
    setToastMessage(msg);
    setTimeout(() => {
      setToastMessage((prev) => (prev === msg ? null : prev));
    }, 3500);
  };

  const handleRoleChange = (newRole: UserRole) => {
    setRole(newRole);
    setSelectedSubject(null);
    setActiveStudentTab('browse');
  };

  const handleOpenUpload = () => {
    setUploadInitSubjectId(undefined);
    setUploadInitModule(undefined);
    setIsUploadModalOpen(true);
  };

  const handleOpenUploadForSubject = (subject: Subject, moduleNumber: number) => {
    setUploadInitSubjectId(subject.id);
    setUploadInitModule(moduleNumber);
    setIsUploadModalOpen(true);
  };

  const handleUploadSuccess = (newResource: Resource) => {
    setResources((prev) => [newResource, ...prev]);
    showToast(`Uploaded "${newResource.title}". Routed to MIC Moderator Queue!`);
    if (role === 'student') {
      setActiveStudentTab('my-uploads');
    }
  };

  const handleApproveResource = (resourceId: string) => {
    const target = resources.find((r) => r.id === resourceId);
    if (!target) return;

    setResources((prev) =>
      prev.map((r) =>
        r.id === resourceId
          ? {
              ...r,
              status: 'APPROVED',
              isVerified: true,
              moderatorNotes: 'Verified syllabus alignment and academic integrity.',
            }
          : r
      )
    );

    const newLog: ModerationLog = {
      id: `log-${Date.now()}`,
      resourceId,
      resourceTitle: target.title,
      action: 'APPROVED',
      moderatorName: 'Tanmay Kulkarni (MIC Moderator)',
      timestamp: new Date().toISOString(),
      reason: 'Verified accurate content & module tags.',
    };
    setModerationLogs((prev) => [newLog, ...prev]);
    showToast(`Approved "${target.title}" — now live with Verified badge!`);
  };

  const handleRejectResource = (resourceId: string, reason: string) => {
    const target = resources.find((r) => r.id === resourceId);
    if (!target) return;

    setResources((prev) =>
      prev.map((r) =>
        r.id === resourceId
          ? {
              ...r,
              status: 'REJECTED',
              isVerified: false,
              moderatorNotes: reason,
            }
          : r
      )
    );

    const newLog: ModerationLog = {
      id: `log-${Date.now()}`,
      resourceId,
      resourceTitle: target.title,
      action: 'REJECTED',
      moderatorName: 'Tanmay Kulkarni (MIC Moderator)',
      timestamp: new Date().toISOString(),
      reason,
    };
    setModerationLogs((prev) => [newLog, ...prev]);
    showToast(`Rejected "${target.title}". Contributor notified.`);
  };

  const handleRequestChanges = (resourceId: string, notes: string) => {
    const target = resources.find((r) => r.id === resourceId);
    if (!target) return;

    setResources((prev) =>
      prev.map((r) =>
        r.id === resourceId
          ? {
              ...r,
              status: 'CHANGES_REQUESTED',
              isVerified: false,
              moderatorNotes: notes,
            }
          : r
      )
    );

    const newLog: ModerationLog = {
      id: `log-${Date.now()}`,
      resourceId,
      resourceTitle: target.title,
      action: 'CHANGES_REQUESTED',
      moderatorName: 'Tanmay Kulkarni (MIC Moderator)',
      timestamp: new Date().toISOString(),
      reason: notes,
    };
    setModerationLogs((prev) => [newLog, ...prev]);
    showToast(`Requested revisions for "${target.title}".`);
  };

  const handleSubmitReport = (report: UserReport) => {
    setReports((prev) => [report, ...prev]);
    showToast('Report submitted to MIC Moderators for verification.');
  };

  const handleResolveReport = (reportId: string) => {
    setReports((prev) =>
      prev.map((r) => (r.id === reportId ? { ...r, resolved: true } : r))
    );
    showToast('Report marked as resolved.');
  };

  const handleAddSubject = (newSub: Subject) => {
    setSubjects((prev) => [...prev, newSub]);
    showToast(`Added "${newSub.code} - ${newSub.name}" to catalog!`);
  };

  const handleDeleteSubject = (subjectId: string) => {
    setSubjects((prev) => prev.filter((s) => s.id !== subjectId));
    showToast('Subject removed from catalog.');
  };

  const pendingCount = resources.filter((r) => r.status === 'PENDING').length;

  const quickJumpMatches = subjects.filter((s) => {
    const q = quickJumpQuery.toLowerCase().trim();
    if (!q) return true;
    return (
      s.code.toLowerCase().includes(q) ||
      s.name.toLowerCase().includes(q) ||
      s.department.toLowerCase().includes(q)
    );
  });

  return (
    <div className="min-h-screen flex flex-col bg-[var(--bg-page)] text-[var(--text-main)] selection:bg-[var(--accent-primary)] selection:text-[var(--accent-primary-text)] transition-colors">
      <Navbar
        role={role}
        onRoleChange={handleRoleChange}
        onOpenUpload={handleOpenUpload}
        pendingCount={pendingCount}
        activeStudentTab={activeStudentTab}
        onStudentTabChange={(tab) => {
          setActiveStudentTab(tab);
          setSelectedSubject(null);
        }}
        onOpenQuickJump={() => setIsQuickJumpOpen(true)}
        theme={theme}
        onToggleTheme={handleToggleTheme}
      />

      <AnimatePresence>
        {toastMessage && (
          <motion.div
            initial={{ opacity: 0, y: 18, scale: 0.96 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 12, scale: 0.96 }}
            transition={{ type: 'spring', stiffness: 460, damping: 28 }}
            className="fixed bottom-5 right-5 z-50 flex items-center gap-3 rounded-xl border-2 border-[var(--border-main)] bg-[var(--bg-surface)] px-4 py-3 text-xs font-bold text-[var(--text-main)] shadow-[4px_4px_0_var(--shadow-color)]"
          >
            <span className="h-2.5 w-2.5 rounded-full bg-[#22C55E]" />
            <span>{toastMessage}</span>
          </motion.div>
        )}
      </AnimatePresence>

      <main className="mx-auto w-full max-w-7xl flex-1 px-4 sm:px-6 py-7">
        {role === 'student' && (
          <>
            {activeStudentTab === 'my-uploads' ? (
              <ContributorDashboard
                resources={resources}
                currentUploaderEmail="rohan.sharma2022@vitstudent.ac.in"
                onOpenUpload={handleOpenUpload}
                onPreviewResource={(res: Resource) => setPreviewResource(res)}
              />
            ) : selectedSubject ? (
              <SubjectView
                subject={selectedSubject}
                resources={resources}
                onBack={() => setSelectedSubject(null)}
                onPreviewResource={(res: Resource) => setPreviewResource(res)}
                onReportResource={(res: Resource) => setReportTargetResource(res)}
                onOpenUploadForSubject={handleOpenUploadForSubject}
              />
            ) : (
              <SemesterSelector
                subjects={subjects}
                resources={resources}
                onSelectSubject={handleSelectSubject}
                searchQuery={searchQuery}
                onSearchChange={setSearchQuery}
                bookmarkedIds={pinnedIds}
                onToggleBookmark={handleToggleBookmark}
                recentSubjects={recentSubjects}
                onClearRecent={handleClearRecent}
                onOpenCommandPalette={() => setIsQuickJumpOpen(true)}
              />
            )}
          </>
        )}

        {role === 'contributor' && (
          <ContributorDashboard
            resources={resources}
            currentUploaderEmail="rohan.sharma2022@vitstudent.ac.in"
            onOpenUpload={handleOpenUpload}
            onPreviewResource={(res: Resource) => setPreviewResource(res)}
          />
        )}

        {role === 'moderator' && (
          <ModeratorQueue
            resources={resources}
            moderationLogs={moderationLogs}
            reports={reports}
            onApprove={handleApproveResource}
            onReject={handleRejectResource}
            onRequestChanges={handleRequestChanges}
            onPreviewResource={(res: Resource) => setPreviewResource(res)}
            onResolveReport={handleResolveReport}
          />
        )}

        {role === 'admin' && (
          <AdminCatalog
            subjects={subjects}
            onAddSubject={handleAddSubject}
            onDeleteSubject={handleDeleteSubject}
          />
        )}
      </main>

      <footer className="mt-14 border-t-2 border-[var(--border-main)] bg-[var(--bg-surface)]">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 py-7 flex flex-col sm:flex-row items-center justify-between gap-4 text-xs text-[var(--text-sub)]">
          <div className="flex flex-wrap items-center gap-3">
            <span className="font-mono font-extrabold text-[var(--text-main)]">
              VIT-Prep 2.0
            </span>
            <span>•</span>
            <span>MIC Development — Centralized Study Resource &amp; Exam Vault</span>
          </div>

          <div className="flex items-center gap-3 font-mono text-[11px] font-bold">
            <span className="flex items-center gap-1.5 text-[#22C55E]">
              <span className="h-2 w-2 rounded-full bg-[#22C55E]" />
              VIT VERIFIED VAULT
            </span>
            <span>•</span>
            <span>PRESS CTRL+K TO JUMP</span>
          </div>
        </div>
      </footer>

      <AnimatePresence>
        {isQuickJumpOpen && (
          <div className="fixed inset-0 z-50 flex items-start justify-center pt-20 p-4">
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => setIsQuickJumpOpen(false)}
              className="fixed inset-0 bg-black/70 backdrop-blur-xs"
            />
            <motion.div
              initial={{ opacity: 0, scale: 0.96, y: -10 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.96, y: -8 }}
              transition={{ type: 'spring', stiffness: 460, damping: 30 }}
              className="mic-window relative z-10 w-full max-w-xl rounded-2xl overflow-hidden"
            >
              <div className="flex items-center gap-3 border-b-2 border-[var(--border-main)] bg-[var(--bg-elevated)] px-4 py-3.5">
                <span className="font-mono text-xs font-extrabold text-[var(--accent-primary)]">
                  JUMP &gt;
                </span>
                <input
                  type="text"
                  autoFocus
                  value={quickJumpQuery}
                  onChange={(e) => setQuickJumpQuery(e.target.value)}
                  placeholder="Type course code (BCSE202L, BMAT201L) or title..."
                  className="flex-1 bg-transparent font-mono text-sm font-semibold text-[var(--text-main)] placeholder:text-[var(--text-sub)] focus:outline-hidden"
                />
                <button
                  type="button"
                  onClick={() => setIsQuickJumpOpen(false)}
                  className="rounded border border-[var(--border-main)] bg-[var(--bg-surface)] px-2 py-0.5 font-mono text-[10px] font-bold text-[var(--text-sub)] hover:text-[var(--text-main)] cursor-pointer"
                >
                  ESC
                </button>
              </div>

              <div className="max-h-80 overflow-y-auto divide-y divide-[var(--border-main)]/30">
                {quickJumpMatches.length === 0 ? (
                  <div className="p-8 text-center font-mono text-xs text-[var(--text-sub)]">
                    No matching course found for &ldquo;{quickJumpQuery}&rdquo;
                  </div>
                ) : (
                  quickJumpMatches.map((subj) => (
                    <button
                      key={subj.id}
                      type="button"
                      onClick={() => {
                        setRole('student');
                        setActiveStudentTab('browse');
                        handleSelectSubject(subj);
                        setIsQuickJumpOpen(false);
                        setQuickJumpQuery('');
                      }}
                      className="flex w-full items-center justify-between gap-3 px-4 py-3 text-left hover:bg-[var(--bg-elevated)] transition-colors cursor-pointer"
                    >
                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <span className="rounded bg-[var(--accent-primary)] px-2 py-0.5 font-mono text-xs font-extrabold text-[var(--accent-primary-text)]">
                            {subj.code}
                          </span>
                          <span className="font-mono text-[11px] font-bold text-[var(--text-sub)]">
                            SEM {subj.semester}
                          </span>
                        </div>
                        <p className="mt-1 truncate text-sm font-bold text-[var(--text-main)]">
                          {subj.name}
                        </p>
                      </div>
                      <span className="shrink-0 font-mono text-xs font-extrabold text-[var(--accent-primary)]">
                        OPEN →
                      </span>
                    </button>
                  ))
                )}
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

     <ResourcePreviewModal
        resource={previewResource}
        onClose={() => setPreviewResource(null)}
        onDownload={(res) => {
          showToast(`Downloaded "${res.title}" as PDF!`);
        }}
      />

      <UploadModal
        isOpen={isUploadModalOpen}
        onClose={() => setIsUploadModalOpen(false)}
        subjects={subjects}
        initialSubjectId={uploadInitSubjectId}
        initialModuleNumber={uploadInitModule}
        onUploadSuccess={handleUploadSuccess}
      />

      <ReportModal
        resource={reportTargetResource}
        onClose={() => setReportTargetResource(null)}
        onSubmitReport={handleSubmitReport}
      />
    </div>
  );
}