'use client';

import React, { useState, useEffect, useMemo, useRef } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import {
  UserRole,
  Subject,
  Resource,
  ModerationLog,
  UserReport,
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
import { ModeratorQueue } from '@/components/ModeratorQueue';
import { ContributorDashboard } from '@/components/ContributorDashboard';
import { AdminCatalog } from '@/components/AdminCatalog';
import { ReportModal } from '@/components/ReportModal';
import { PYQAnalysisPreview } from '@/components/PYQAnalysisPreview';
import { MicHexLogo } from '@/components/MicHexLogo';
import { SearchIcon, CloseIcon } from '@/components/icons';

const BOOKMARKS_STORAGE_KEY = 'vitprep_pinned_subjects_v2';
const RECENT_STORAGE_KEY = 'vitprep_recent_subjects_v2';
const THEME_STORAGE_KEY = 'vitprep_theme_v2';

export default function Home() {
  // Theme State ('dark' = Carbon Obsidian, 'light' = Ice & Navy)
  const [theme, setTheme] = useState<'dark' | 'light'>('dark');

  // Roles and Navigation
  const [currentRole, setCurrentRole] = useState<UserRole>('student');
  const [activeTab, setActiveTab] = useState<
    'browse' | 'my-uploads' | 'moderator' | 'admin'
  >('browse');

  // Core Data State
  const [subjects, setSubjects] = useState<Subject[]>(INITIAL_SUBJECTS);
  const [resources, setResources] = useState<Resource[]>(INITIAL_RESOURCES);
  const [moderationLogs, setModerationLogs] = useState<ModerationLog[]>(
    INITIAL_MODERATION_LOGS
  );
  const [reports, setReports] = useState<UserReport[]>([
    {
      id: 'rep-01',
      resourceId: 'res-os-03',
      resourceTitle: 'Winter 2023-24 CAT-2 Question Paper',
      reason: 'WRONG_TAGGING',
      notes:
        'Question 3 covers Virtual Memory which is technically Module 4 not Module 3.',
      reportedBy: 'student.feedback@vitstudent.ac.in',
      timestamp: '2026-10-28T10:00:00Z',
      resolved: false,
    },
  ]);

  // Browsing, Bookmarks & Recently Viewed State
  const [selectedSubject, setSelectedSubject] = useState<Subject | null>(null);
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [bookmarkedIds, setBookmarkedIds] = useState<string[]>([]);
  const [recentIds, setRecentIds] = useState<string[]>([]);

  // Ctrl + K Command Palette State
  const [isCommandOpen, setIsCommandOpen] = useState<boolean>(false);
  const [commandQuery, setCommandQuery] = useState<string>('');
  const commandInputRef = useRef<HTMLInputElement>(null);

  // Modals State
  const [isUploadOpen, setIsUploadOpen] = useState(false);
  const [uploadSubjectId, setUploadSubjectId] = useState<string | undefined>(
    undefined
  );
  const [uploadModuleNumber, setUploadModuleNumber] = useState<
    number | undefined
  >(undefined);
  const [previewResource, setPreviewResource] = useState<Resource | null>(null);
  const [reportingResource, setReportingResource] = useState<Resource | null>(
    null
  );

  // Hydrate Theme, Bookmarks & Recently Viewed from localStorage
  useEffect(() => {
    try {
      const savedTheme = localStorage.getItem(THEME_STORAGE_KEY);
      if (savedTheme === 'light' || savedTheme === 'dark') {
        setTheme(savedTheme);
        document.documentElement.setAttribute('data-theme', savedTheme);
      } else {
        document.documentElement.setAttribute('data-theme', 'dark');
      }

      const savedPins = JSON.parse(
        localStorage.getItem(BOOKMARKS_STORAGE_KEY) || '[]'
      );
      const savedRecent = JSON.parse(
        localStorage.getItem(RECENT_STORAGE_KEY) || '[]'
      );
      if (Array.isArray(savedPins)) setBookmarkedIds(savedPins);
      if (Array.isArray(savedRecent)) setRecentIds(savedRecent);
    } catch {
      document.documentElement.setAttribute('data-theme', 'dark');
    }
  }, []);

  const handleToggleTheme = () => {
    const nextTheme = theme === 'dark' ? 'light' : 'dark';
    setTheme(nextTheme);
    document.documentElement.setAttribute('data-theme', nextTheme);
    try {
      localStorage.setItem(THEME_STORAGE_KEY, nextTheme);
    } catch {
      // Ignore storage write errors
    }
  };

  // Global Ctrl + K / Cmd + K Keyboard Listener
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setCommandQuery('');
        setIsCommandOpen((prev) => !prev);
      } else if (e.key === 'Escape') {
        setIsCommandOpen(false);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, []);

  useEffect(() => {
    if (isCommandOpen) {
      setTimeout(() => commandInputRef.current?.focus(), 30);
    }
  }, [isCommandOpen]);

  const handleToggleBookmark = (subjectId: string, e: React.MouseEvent) => {
    e.stopPropagation();
    setBookmarkedIds((prev) => {
      const updated = prev.includes(subjectId)
        ? prev.filter((id) => id !== subjectId)
        : [subjectId, ...prev];
      try {
        localStorage.setItem(BOOKMARKS_STORAGE_KEY, JSON.stringify(updated));
      } catch {
        // Ignore storage write errors
      }
      return updated;
    });
  };

  const handleSelectSubject = (subj: Subject) => {
    setActiveTab('browse');
    setSelectedSubject(subj);
    setRecentIds((prev) => {
      const updated = [subj.id, ...prev.filter((id) => id !== subj.id)].slice(
        0,
        4
      );
      try {
        localStorage.setItem(RECENT_STORAGE_KEY, JSON.stringify(updated));
      } catch {
        // Ignore storage write errors
      }
      return updated;
    });
  };

  const handleClearRecent = () => {
    setRecentIds([]);
    try {
      localStorage.removeItem(RECENT_STORAGE_KEY);
    } catch {
      // Ignore
    }
  };

  const recentSubjects = useMemo(() => {
    return recentIds
      .map((id) => subjects.find((s) => s.id === id))
      .filter((s): s is Subject => Boolean(s));
  }, [recentIds, subjects]);

  const commandMatches = useMemo(() => {
    const q = commandQuery.trim().toLowerCase();
    if (!q) return subjects.slice(0, 7);
    return subjects
      .filter(
        (s) =>
          s.code.toLowerCase().includes(q) ||
          s.name.toLowerCase().includes(q) ||
          s.department.toLowerCase().includes(q)
      )
      .slice(0, 8);
  }, [subjects, commandQuery]);

  const contributorEmail = 'rohan.sharma2022@vitstudent.ac.in';

  const pendingReviewCount = resources.filter(
    (r) => r.status === 'PENDING'
  ).length;
  const myUploadsCount = resources.filter(
    (r) =>
      r.uploaderEmail === contributorEmail ||
      r.uploaderRegNo === '22BCE1042' ||
      r.uploaderName.includes('Rohan')
  ).length;

  const handleUploadSuccess = (newResource: Resource) => {
    setResources((prev) => [newResource, ...prev]);
    alert(
      `Success! "${newResource.title}" has been submitted to the Moderator Review Queue.`
    );
  };

  const handleOpenUploadForSubject = (
    subject: Subject,
    moduleNumber: number
  ) => {
    setUploadSubjectId(subject.id);
    setUploadModuleNumber(moduleNumber);
    setIsUploadOpen(true);
  };

  const handleApprove = (resourceId: string, moderatorNotes?: string) => {
    const res = resources.find((r) => r.id === resourceId);
    if (!res) return;

    setResources((prev) =>
      prev.map((r) =>
        r.id === resourceId
          ? {
              ...r,
              status: 'APPROVED',
              isVerified: true,
              verifiedBy: 'MIC Moderator Lead',
              verifiedAt: new Date().toISOString(),
              moderatorNotes,
            }
          : r
      )
    );

    const log: ModerationLog = {
      id: `log-${Date.now()}`,
      resourceId,
      resourceTitle: res.title,
      action: 'APPROVED',
      moderatorName: 'MIC Moderator Lead',
      timestamp: new Date().toISOString(),
      reason:
        moderatorNotes || 'Content vetted, verified accurate for AY 2026-27.',
    };

    setModerationLogs((prev) => [log, ...prev]);
  };

  const handleReject = (resourceId: string, reason: string) => {
    const res = resources.find((r) => r.id === resourceId);
    if (!res) return;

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

    const log: ModerationLog = {
      id: `log-${Date.now()}`,
      resourceId,
      resourceTitle: res.title,
      action: 'REJECTED',
      moderatorName: 'MIC Moderator Lead',
      timestamp: new Date().toISOString(),
      reason,
    };

    setModerationLogs((prev) => [log, ...prev]);
  };

  const handleRequestChanges = (resourceId: string, notes: string) => {
    const res = resources.find((r) => r.id === resourceId);
    if (!res) return;

    setResources((prev) =>
      prev.map((r) =>
        r.id === resourceId
          ? {
              ...r,
              status: 'CHANGES_REQUESTED',
              moderatorNotes: notes,
            }
          : r
      )
    );

    const log: ModerationLog = {
      id: `log-${Date.now()}`,
      resourceId,
      resourceTitle: res.title,
      action: 'CHANGES_REQUESTED',
      moderatorName: 'MIC Moderator Lead',
      timestamp: new Date().toISOString(),
      reason: notes,
    };

    setModerationLogs((prev) => [log, ...prev]);
  };

  const handleAddSubject = (newSubject: Subject) => {
    setSubjects((prev) => [...prev, newSubject]);
  };

  const handleDeleteSubject = (subjectId: string) => {
    setSubjects((prev) => prev.filter((s) => s.id !== subjectId));
  };

  const handleSubmitReport = (report: UserReport) => {
    setReports((prev) => [report, ...prev]);
    alert(
      'Thank you for reporting. This item has been routed to the Moderator Queue for verification.'
    );
  };

  const handleResolveReport = (reportId: string) => {
    setReports((prev) =>
      prev.map((r) => (r.id === reportId ? { ...r, resolved: true } : r))
    );
  };

  return (
    <div className="min-h-screen flex flex-col bg-[var(--bg-page)] text-[var(--text-main)] transition-colors duration-200">
      <Navbar
        currentRole={currentRole}
        onRoleChange={setCurrentRole}
        activeTab={activeTab}
        onTabChange={(tab) => {
          setActiveTab(tab);
          if (tab === 'browse') {
            setSelectedSubject(null);
          }
        }}
        onOpenUpload={() => {
          setUploadSubjectId(undefined);
          setUploadModuleNumber(undefined);
          setIsUploadOpen(true);
        }}
        pendingReviewCount={pendingReviewCount}
        myUploadsCount={myUploadsCount}
        onOpenSearch={() => {
          setCommandQuery('');
          setIsCommandOpen(true);
        }}
        theme={theme}
        onToggleTheme={handleToggleTheme}
      />

      {/* Main Container */}
      <main className="flex-1 mx-auto w-full max-w-7xl px-4 py-8 sm:px-6">
        {activeTab === 'browse' && (
          <>
            {selectedSubject ? (
              <div className="space-y-6">
                <SubjectView
                  subject={selectedSubject}
                  resources={resources}
                  onBack={() => setSelectedSubject(null)}
                  onPreviewResource={setPreviewResource}
                  onReportResource={setReportingResource}
                  onOpenUploadForSubject={handleOpenUploadForSubject}
                />
                <PYQAnalysisPreview subjectCode={selectedSubject.code} />
              </div>
            ) : (
              <SemesterSelector
                subjects={subjects}
                resources={resources}
                onSelectSubject={handleSelectSubject}
                searchQuery={searchQuery}
                onSearchChange={setSearchQuery}
                bookmarkedIds={bookmarkedIds}
                onToggleBookmark={handleToggleBookmark}
                recentSubjects={recentSubjects}
                onClearRecent={handleClearRecent}
                onOpenCommandPalette={() => {
                  setCommandQuery('');
                  setIsCommandOpen(true);
                }}
              />
            )}
          </>
        )}

        {activeTab === 'my-uploads' && (
          <ContributorDashboard
            resources={resources}
            currentUploaderEmail={contributorEmail}
            onOpenUpload={() => {
              setUploadSubjectId(undefined);
              setUploadModuleNumber(undefined);
              setIsUploadOpen(true);
            }}
            onPreviewResource={setPreviewResource}
          />
        )}

        {activeTab === 'moderator' && (
          <ModeratorQueue
            resources={resources}
            moderationLogs={moderationLogs}
            reports={reports}
            onApprove={handleApprove}
            onReject={handleReject}
            onRequestChanges={handleRequestChanges}
            onPreviewResource={setPreviewResource}
            onResolveReport={handleResolveReport}
          />
        )}

        {activeTab === 'admin' && (
          <AdminCatalog
            subjects={subjects}
            onAddSubject={handleAddSubject}
            onDeleteSubject={handleDeleteSubject}
          />
        )}
      </main>

      {/* Ctrl + K Command Palette Quick-Search Modal */}
      <AnimatePresence>
        {isCommandOpen && (
          <div className="fixed inset-0 z-50 flex items-start justify-center pt-[12vh] px-4">
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.15 }}
              onClick={() => setIsCommandOpen(false)}
              className="fixed inset-0 bg-black/65 backdrop-blur-xs"
            />

            <motion.div
              initial={{ opacity: 0, scale: 0.96, y: -10 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.96, y: -10 }}
              transition={{ duration: 0.16, ease: 'easeOut' }}
              className="relative z-10 w-full max-w-xl overflow-hidden rounded-2xl border-2 border-[var(--border-main)] bg-[var(--bg-surface)] shadow-[6px_6px_0_var(--shadow-color)]"
            >
              <div className="flex items-center border-b-2 border-[var(--border-main)] px-4 py-3.5">
                <SearchIcon className="mr-3 h-5 w-5 shrink-0 text-[var(--accent-primary)]" />
                <input
                  ref={commandInputRef}
                  type="text"
                  value={commandQuery}
                  onChange={(e) => setCommandQuery(e.target.value)}
                  placeholder="Jump to course code (BCSE202L) or subject name..."
                  className="w-full bg-transparent text-sm font-semibold text-[var(--text-main)] placeholder:text-[var(--text-sub)] focus:outline-none sm:text-base"
                />
                <button
                  type="button"
                  onClick={() => setIsCommandOpen(false)}
                  className="rounded-lg p-1 text-[var(--text-sub)] hover:text-[var(--text-main)] cursor-pointer"
                >
                  <CloseIcon className="h-4 w-4" />
                </button>
              </div>

              <div className="max-h-80 overflow-y-auto p-2">
                {commandMatches.length === 0 ? (
                  <p className="py-8 text-center text-xs font-medium text-[var(--text-sub)]">
                    No matching courses found for &ldquo;{commandQuery}&rdquo;
                  </p>
                ) : (
                  commandMatches.map((subj) => (
                    <button
                      key={subj.id}
                      type="button"
                      onClick={() => {
                        handleSelectSubject(subj);
                        setIsCommandOpen(false);
                      }}
                      className="group flex w-full items-center justify-between gap-3 rounded-xl px-3.5 py-2.5 text-left transition-colors hover:bg-[var(--bg-elevated)] cursor-pointer"
                    >
                      <div className="flex min-w-0 items-center gap-3">
                        <span className="shrink-0 rounded-md border border-[var(--border-main)]/40 bg-[var(--bg-elevated)] px-2 py-0.5 font-mono text-xs font-bold text-[var(--accent-primary)]">
                          {subj.code}
                        </span>
                        <span className="truncate text-sm font-bold text-[var(--text-main)]">
                          {subj.name}
                        </span>
                      </div>
                      <span className="shrink-0 font-mono text-xs font-bold text-[var(--text-sub)] group-hover:text-[var(--accent-primary)]">
                        Open →
                      </span>
                    </button>
                  ))
                )}
              </div>

              <div className="flex items-center justify-between border-t border-[var(--border-main)]/40 bg-[var(--bg-elevated)] px-4 py-2 text-[11px] font-medium text-[var(--text-sub)]">
                <span>Instant course navigation</span>
                <span className="font-mono font-bold text-[var(--text-main)]">
                  ESC to close
                </span>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* MODALS */}
      <UploadModal
        isOpen={isUploadOpen}
        onClose={() => setIsUploadOpen(false)}
        subjects={subjects}
        initialSubjectId={uploadSubjectId}
        initialModuleNumber={uploadModuleNumber}
        onUploadSuccess={handleUploadSuccess}
      />

      <ResourcePreviewModal
        resource={previewResource}
        onClose={() => setPreviewResource(null)}
        onDownload={(res) => {
          if (res.fileUrl.startsWith('http')) {
            window.open(res.fileUrl, '_blank');
          } else {
            alert(`Downloading "${res.title}"`);
          }
        }}
      />

      <ReportModal
        resource={reportingResource}
        onClose={() => setReportingResource(null)}
        onSubmitReport={handleSubmitReport}
      />

      {/* MIC Ecosystem Footer */}
      <footer className="mt-16 border-t-2 border-[var(--border-main)] bg-[var(--bg-surface)] py-8 text-xs text-[var(--text-sub)] transition-colors duration-200">
        <div className="mx-auto flex max-w-7xl flex-col items-center justify-between gap-4 px-4 sm:flex-row sm:px-6">
          <div className="flex items-center gap-3">
            <MicHexLogo className="h-7 w-7" />
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <span
                  style={{ fontFamily: 'var(--font-pixelify), monospace' }}
                  className="text-base font-bold text-[var(--text-main)]"
                >
                  VIT-Prep
                </span>
                <span className="rounded-md border border-[var(--border-main)]/40 bg-[var(--bg-elevated)] px-2.5 py-0.5 text-[11px] font-bold text-[var(--text-main)]">
                  Crafted by MIC Development
                </span>
              </div>
              <p className="mt-0.5 text-[11px] text-[var(--text-sub)]">
                Microsoft Innovations Club • Team 3 • AY 2026–27
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-5 font-semibold">
            <a
              href="https://ffcs.microsoftinnovationsclub.in"
              target="_blank"
              rel="noreferrer"
              className="transition-colors hover:text-[var(--accent-primary)]"
            >
              FFCS Planner
            </a>
            <a
              href="https://pyq.microsoftinnovationsclub.in"
              target="_blank"
              rel="noreferrer"
              className="transition-colors hover:text-[var(--accent-primary)]"
            >
              PYQ Vault
            </a>
            <button
              type="button"
              onClick={() => {
                setCurrentRole('moderator');
                setActiveTab('moderator');
              }}
              className="transition-colors hover:text-[var(--accent-primary)] cursor-pointer"
            >
              Moderator Portal
            </button>
            <button
              type="button"
              onClick={() => {
                setCurrentRole('admin');
                setActiveTab('admin');
              }}
              className="transition-colors hover:text-[var(--accent-primary)] cursor-pointer"
            >
              Admin Catalog
            </button>
          </div>
        </div>
      </footer>
    </div>
  );
}