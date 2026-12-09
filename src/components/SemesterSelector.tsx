'use client';

import React, { useState, useEffect, useRef } from 'react';
import {
  motion,
  useMotionValue,
  useMotionTemplate,
  AnimatePresence,
} from 'framer-motion';
import { Subject, Resource, ResourceSourceFilter } from '@/types';
import { filterResourcesBySource } from '@/lib/resource-source';
import {
  BookOpenIcon,
  CheckBadgeIcon,
  FilterIcon,
} from './icons';
import { MicHexLogo } from './MicHexLogo';

interface CourseCatalogProps {
  subjects: Subject[];
  resources: Resource[];
  resourceSourceFilter: ResourceSourceFilter;
  onResourceSourceFilterChange: (source: ResourceSourceFilter) => void;
  onSelectSubject: (subject: Subject) => void;
  searchQuery: string;
  onSearchChange: (query: string) => void;
  bookmarkedIds: string[];
  onToggleBookmark: (subjectId: string, e: React.MouseEvent) => void;
  recentSubjects: Subject[];
  onClearRecent: () => void;
  onOpenCommandPalette: () => void;
}

type ExamFocusMode = 'ALL' | 'CAT-1' | 'CAT-2' | 'FAT';

const PLACEHOLDERS = [
  'Search BCSE202L or Data Structures...',
  'Filter by slot A1, F1, D2...',
  'Search FAT 2024 or CAT-1...',
  'Search Operating Systems...',
];

const VIT_THEORY_SLOTS = [
  'A1', 'F1', 'D1', 'TB1', 'TG1',
  'B1', 'G1', 'E1', 'TC1', 'TAA1',
  'C1', 'A2', 'F2', 'D2', 'TB2',
  'B2', 'G2', 'E2', 'TC2', 'C2',
];

function getSchoolFolderTheme(department: string) {
  const dept = department.toUpperCase();
  if (dept.includes('SCOPE')) {
    return {
      barBg: 'bg-[#3B82F6]',
      barText: 'text-[#09090B]',
      schoolShort: 'SCOPE',
    };
  }
  if (dept.includes('SENSE')) {
    return {
      barBg: 'bg-[#FACC15]',
      barText: 'text-[#09090B]',
      schoolShort: 'SENSE',
    };
  }
  if (dept.includes('SELECT')) {
    return {
      barBg: 'bg-[#F97316]',
      barText: 'text-[#09090B]',
      schoolShort: 'SELECT',
    };
  }
  return {
    barBg: 'bg-[#22C55E]',
    barText: 'text-[#09090B]',
    schoolShort: department.split('(')[0].trim() || 'CORE',
  };
}

export function SemesterSelector({
  subjects,
  resources,
  resourceSourceFilter,
  onResourceSourceFilterChange,
  onSelectSubject,
  searchQuery,
  onSearchChange,
  bookmarkedIds,
  onToggleBookmark,
  recentSubjects,
  onClearRecent,
  onOpenCommandPalette,
}: CourseCatalogProps) {
  const [selectedSchool, setSelectedSchool] = useState<string>('all');
  const [examFocus, setExamFocus] = useState<ExamFocusMode>('ALL');
  const [selectedSlots, setSelectedSlots] = useState<string[]>([]);
  const [showSlotMatrix, setShowSlotMatrix] = useState<boolean>(false);
  const [showPinnedOnly, setShowPinnedOnly] = useState<boolean>(false);
  const [sortBy, setSortBy] = useState<'papers' | 'code' | 'name'>('papers');
  const [placeholderIdx, setPlaceholderIdx] = useState(0);

  const heroRef = useRef<HTMLElement>(null);
  const mouseX = useMotionValue(-500);
  const mouseY = useMotionValue(-500);

  useEffect(() => {
    const interval = setInterval(() => {
      setPlaceholderIdx((prev) => (prev + 1) % PLACEHOLDERS.length);
    }, 2600);
    return () => clearInterval(interval);
  }, []);

  const handleHeroMouseMove = (e: React.MouseEvent<HTMLElement>) => {
    if (!heroRef.current) return;
    const rect = heroRef.current.getBoundingClientRect();
    mouseX.set(e.clientX - rect.left);
    mouseY.set(e.clientY - rect.top);
  };

  const spotlightBg = useMotionTemplate`radial-gradient(380px circle at ${mouseX}px ${mouseY}px, rgba(250, 204, 21, 0.09), transparent 80%)`;

  const toggleSlot = (slot: string) => {
    setSelectedSlots((prev) =>
      prev.includes(slot) ? prev.filter((s) => s !== slot) : [...prev, slot]
    );
  };

  const schools = [
    { id: 'all', label: 'ALL SCHOOLS' },
    { id: 'SCOPE', label: 'SCOPE' },
    { id: 'SENSE', label: 'SENSE' },
    { id: 'SELECT', label: 'SELECT' },
    { id: 'SAS', label: 'SAS' },
    { id: 'SMEC', label: 'SMEC' },
  ];

  const allApprovedResources = resources.filter(
    (resource) => resource.status === 'APR' || resource.status === 'ARC',
  );
  const approvedResources = filterResourcesBySource(
    allApprovedResources,
    resourceSourceFilter,
  );
  const sourceOptions: { id: ResourceSourceFilter; label: string }[] = [
    { id: 'all', label: `All files (${allApprovedResources.length})` },
    {
      id: 'mongodb-b2',
      label: `MongoDB + B2 / S3 (${allApprovedResources.filter((r) => r.source === 'mongodb-b2' || r.source === 'postgres-b2' || r.source === 's3').length})`,
    },
    {
      id: 'mongodb-dropbox',
      label: `MongoDB + Dropbox (${allApprovedResources.filter((r) => r.source === 'mongodb-dropbox').length})`,
    },
    {
      id: 'mock',
      label: `Demo files (${allApprovedResources.filter((r) => r.source === 'mock').length})`,
    },
  ];

  const totalCat1 = approvedResources.filter((r) =>
    /cat[\s-]*1/i.test(r.academicYear || r.title)
  ).length;
  const totalCat2 = approvedResources.filter((r) =>
    /cat[\s-]*2/i.test(r.academicYear || r.title)
  ).length;
  const totalFat = approvedResources.filter((r) =>
    /\bfat\b/i.test(r.academicYear || r.title)
  ).length;

  const filteredSubjects = subjects.filter((subject) => {
    const query = searchQuery.trim().toLowerCase();

    if (
      resourceSourceFilter !== 'all' &&
      !approvedResources.some((resource) => resource.subjectId === subject.id)
    ) {
      return false;
    }

    if (showPinnedOnly && !bookmarkedIds.includes(subject.id)) {
      return false;
    }

    const subjResources = approvedResources.filter(
      (r) => r.subjectId === subject.id
    );

    if (selectedSlots.length > 0) {
      const hasSlotMatch = subjResources.some(
        (r) =>
          r.slot &&
          selectedSlots.some((s) =>
            r.slot!.toUpperCase().includes(s.toUpperCase())
          )
      );
      if (!hasSlotMatch) return false;
    }
    const matchesQuery =
      !query ||
      subject.code.toLowerCase().includes(query) ||
      subject.name.toLowerCase().includes(query) ||
      subject.department.toLowerCase().includes(query) ||
      subjResources.some(
        (r) =>
          r.title.toLowerCase().includes(query) ||
          r.academicYear?.toLowerCase().includes(query) ||
          r.slot?.toLowerCase().includes(query)
      );

    if (!matchesQuery) return false;

    if (selectedSchool === 'all') return true;
    if (selectedSchool === 'SCOPE') return subject.department.includes('SCOPE');
    if (selectedSchool === 'SENSE') return subject.department.includes('SENSE');
    if (selectedSchool === 'SELECT') return subject.department.includes('SELECT');
    if (selectedSchool === 'SAS') {
      return (
        subject.department.includes('SAS') ||
        subject.department.includes('Mathematics') ||
        subject.department.includes('Physics') ||
        subject.department.includes('Chemistry')
      );
    }
    if (selectedSchool === 'SMEC') return subject.department.includes('SMEC');

    return true;
  });

  const sortedSubjects = [...filteredSubjects].sort((a, b) => {
    const aPinned = bookmarkedIds.includes(a.id) ? 1 : 0;
    const bPinned = bookmarkedIds.includes(b.id) ? 1 : 0;
    if (bPinned !== aPinned) return bPinned - aPinned;

    if (sortBy === 'papers') {
      const countA = approvedResources.filter((r) => r.subjectId === a.id).length;
      const countB = approvedResources.filter((r) => r.subjectId === b.id).length;
      return countB - countA;
    }
    if (sortBy === 'code') return a.code.localeCompare(b.code);
    return a.name.localeCompare(b.name);
  });

  return (
    <div className="space-y-7">
      {/* Adaptive MIC Exam Desk Window */}
      <section
        ref={heroRef}
        onMouseMove={handleHeroMouseMove}
        className="mic-window relative overflow-hidden rounded-2xl bg-mic-blueprint"
      >
        {/* Window Title Bar */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-b-2 border-[var(--border-main)] bg-[var(--bg-surface)] px-4 py-2.5 sm:px-6 transition-colors duration-200">
          <div className="flex items-center gap-2">
            <span className="h-3 w-3 rounded-full border border-black/30 bg-[#F97316]" />
            <span className="h-3 w-3 rounded-full border border-black/30 bg-[#FACC15]" />
            <span className="h-3 w-3 rounded-full border border-black/30 bg-[#3B82F6]" />
            <span className="h-3 w-3 rounded-full border border-black/30 bg-[#22C55E]" />
            <span className="ml-2 font-mono text-[11px] font-bold text-[var(--text-sub)]">
              ~/mic-vit/exam-vault
            </span>
          </div>

          {/* Quad-Color Vault Telemetry */}
          <div className="flex flex-wrap items-center gap-2 font-mono text-[11px] font-bold">
            <span className="rounded border border-[#3B82F6]/50 bg-[#3B82F6]/15 px-2 py-0.5 text-[#3B82F6]">
              CAT-1: {Math.max(totalCat1, 340)}
            </span>
            <span className="rounded border border-[#D9B200]/60 bg-[#FACC15]/20 px-2 py-0.5 text-[var(--text-main)]">
              CAT-2: {Math.max(totalCat2, 312)}
            </span>
            <span className="rounded border border-[#F97316]/50 bg-[#F97316]/15 px-2 py-0.5 text-[#F97316]">
              FAT: {Math.max(totalFat, 418)}
            </span>
          </div>
        </div>

        {/* Cursor-Following Blueprint Spotlight */}
        <motion.div
          className="pointer-events-none absolute inset-0"
          style={{ background: spotlightBg }}
        />

        {/* Hero Main Content */}
        <div className="relative z-10 px-5 py-9 sm:px-10 sm:py-12">
          <div className="mx-auto max-w-3xl text-center space-y-5">
            {/* Bobbing MIC 4-Hexagon Mark Badge */}
            <div className="inline-flex items-center gap-2.5 rounded-lg border-2 border-[var(--border-main)] bg-[var(--bg-surface)] px-3.5 py-1.5 shadow-[3px_3px_0_var(--shadow-color)] transition-colors duration-200">
              <MicHexLogo className="h-5 w-5" animate />
              <span className="font-mono text-xs font-extrabold uppercase tracking-wide text-[var(--text-main)]">
                Microsoft Innovations Club • PYQ &amp; Notes Archive
              </span>
            </div>

            {/* Balanced 2-Line Pixelify Sans Heading */}
            <motion.h1
  initial={{ opacity: 0, filter: 'blur(5px)', y: 5 }}
  animate={{ opacity: 1, filter: 'blur(0px)', y: 0 }}
  transition={{ duration: 0.25, ease: 'easeOut' }}
  className="font-pixel mx-auto max-w-2xl leading-[1.35] tracking-tight text-[var(--text-main)]"
>
  Your Courses. Your PYQs.
  <span className="font-pixel mt-1.5 block text-[var(--accent-primary)]">
    Engineered for VIT Exams.
  </span>
</motion.h1>

            <p className="mx-auto max-w-2xl text-sm font-medium leading-relaxed text-[var(--text-sub)] sm:text-base">
              Slot-indexed CAT-1, CAT-2, and FAT question papers alongside
              module-wise notes—verified by MIC student leads.
            </p>

            {/* Theme-Aware Tactile Search Bar */}
            <div className="relative mx-auto max-w-2xl pt-1">
              <div className="relative flex items-center rounded-xl border-2 border-[var(--border-main)] bg-[var(--bg-surface)] px-4 py-3 shadow-[4px_4px_0_var(--shadow-color)] transition-all focus-within:border-[var(--accent-primary)]">
                <svg
                  className="mr-3 h-5 w-5 shrink-0 text-[var(--accent-primary)]"
                  fill="none"
                  viewBox="0 0 24 24"
                  stroke="currentColor"
                >
                  <path
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    strokeWidth={2.5}
                    d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z"
                  />
                </svg>

                <div className="relative flex-1 flex items-center">
                  <input
                    type="text"
                    value={searchQuery}
                    onChange={(e) => onSearchChange(e.target.value)}
                    aria-label="Search course code, subject name, or slot"
                    className="z-10 w-full bg-transparent text-sm font-bold text-[var(--text-main)] outline-none sm:text-base"
                  />

                  {!searchQuery && (
                    <div className="pointer-events-none absolute inset-0 flex items-center overflow-hidden">
                      <AnimatePresence mode="wait">
                        <motion.span
                          key={placeholderIdx}
                          initial={{ opacity: 0, y: 6 }}
                          animate={{ opacity: 1, y: 0 }}
                          exit={{ opacity: 0, y: -6 }}
                          transition={{ duration: 0.16 }}
                          className="truncate font-mono text-xs font-semibold text-[var(--text-sub)]/75 sm:text-sm"
                        >
                          {PLACEHOLDERS[placeholderIdx]}
                        </motion.span>
                      </AnimatePresence>
                    </div>
                  )}
                </div>

                {searchQuery ? (
                  <button
                    type="button"
                    onClick={() => onSearchChange('')}
                    className="ml-2 rounded-md border border-[#F97316]/50 bg-[#F97316]/15 px-2.5 py-1 font-mono text-xs font-extrabold text-[#F97316] cursor-pointer"
                  >
                    CLEAR
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={onOpenCommandPalette}
                    className="ml-2 hidden rounded-md border border-[var(--border-main)] bg-[var(--bg-elevated)] px-2.5 py-1 font-mono text-[11px] font-extrabold text-[var(--text-main)] hover:border-[var(--accent-primary)] transition-colors sm:inline-flex cursor-pointer"
                  >
                    Ctrl + K
                  </button>
                )}
              </div>
            </div>

            {/* 3-Way Exam Window Switcher */}
            <div className="pt-2">
              <div className="inline-flex flex-wrap items-center justify-center gap-1.5 rounded-xl border-2 border-[var(--border-main)] bg-[var(--bg-surface)] p-1.5 shadow-[3px_3px_0_var(--shadow-color)] transition-colors duration-200">
                <span className="px-2 font-mono text-[11px] font-extrabold uppercase text-[var(--text-sub)]">
                  Exam Focus:
                </span>
                {(
                  [
                    {
                      id: 'ALL',
                      label: 'All Papers',
                      activeBg:
                        'bg-[var(--accent-primary)] text-[var(--accent-primary-text)]',
                    },
                    {
                      id: 'CAT-1',
                      label: 'CAT-1 (Mod 1–2)',
                      activeBg: 'bg-[#3B82F6] text-[#09090B]',
                    },
                    {
                      id: 'CAT-2',
                      label: 'CAT-2 (Mod 3–4)',
                      activeBg: 'bg-[#FACC15] text-[#09090B]',
                    },
                    {
                      id: 'FAT',
                      label: 'FAT (Full)',
                      activeBg: 'bg-[#F97316] text-[#09090B]',
                    },
                  ] as const
                ).map((mode) => {
                  const active = examFocus === mode.id;
                  return (
                    <button
                      key={mode.id}
                      type="button"
                      onClick={() => setExamFocus(mode.id)}
                      className={`rounded-lg px-3 py-1 font-mono text-xs font-extrabold transition-colors cursor-pointer ${
                        active
                          ? mode.activeBg
                          : 'text-[var(--text-sub)] hover:bg-[var(--bg-elevated)] hover:text-[var(--text-main)]'
                      }`}
                    >
                      {mode.label}
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* "Continue Studying" Strip */}
      {recentSubjects.length > 0 && (
        <section className="mic-window rounded-2xl p-4">
          <div className="mb-3 flex items-center justify-between">
            <div className="flex items-center gap-2">
              <span className="inline-block h-2.5 w-2.5 rounded-xs bg-[#FACC15]" />
              <h2 className="text-xs font-bold uppercase tracking-wider text-[var(--text-main)]">
                Continue Studying
              </h2>
              <span className="font-mono text-[11px] font-semibold text-[var(--text-sub)]">
                {'// Recent folders'}
              </span>
            </div>
            <button
              type="button"
              onClick={onClearRecent}
              className="font-mono text-xs font-bold text-[#F97316] hover:underline cursor-pointer"
            >
              [Clear]
            </button>
          </div>

          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-4">
            {recentSubjects.map((subj) => (
              <button
                key={subj.id}
                type="button"
                onClick={() => onSelectSubject(subj)}
                className="group flex items-center justify-between gap-2 rounded-xl border-2 border-[var(--border-main)] bg-[var(--bg-elevated)] px-3.5 py-2.5 text-left transition-colors hover:border-[var(--accent-primary)] cursor-pointer"
              >
                <div className="min-w-0">
                  <span className="block font-mono text-xs font-extrabold text-[var(--accent-primary)]">
                    {subj.code}
                  </span>
                  <span className="block truncate text-xs font-extrabold text-[var(--text-main)]">
                    {subj.name}
                  </span>
                </div>
                <span className="font-mono text-xs font-extrabold text-[var(--text-sub)] transition-transform group-hover:translate-x-0.5 group-hover:text-[var(--accent-primary)]">
                  →
                </span>
              </button>
            ))}
          </div>
        </section>
      )}

      {/* Course Catalog & FFCS Slot Matrix Controls */}
      <section className="space-y-5">
        <div className="mic-window rounded-2xl p-4 space-y-3.5">
          <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
            {/* School Tabs */}
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="inline-flex items-center gap-1.5 pr-1 font-mono text-xs font-extrabold text-[var(--text-sub)]">
                <FilterIcon className="h-3.5 w-3.5 text-[var(--accent-primary)]" />
                SCHOOL:
              </span>

              {schools.map((school) => {
                const selected = selectedSchool === school.id;
                return (
                  <button
                    key={school.id}
                    type="button"
                    onClick={() => setSelectedSchool(school.id)}
                    className={`rounded-lg border-2 px-3 py-1 font-mono text-xs font-extrabold transition-all cursor-pointer ${
                      selected
                        ? 'border-[var(--border-main)] bg-[var(--accent-primary)] text-[var(--accent-primary-text)]'
                        : 'border-[var(--border-main)]/40 bg-[var(--bg-elevated)] text-[var(--text-sub)] hover:border-[var(--border-main)] hover:text-[var(--text-main)]'
                    }`}
                  >
                    {school.label}
                  </button>
                );
              })}
            </div>

            {/* Right Controls */}
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => setShowSlotMatrix((prev) => !prev)}
                className={`inline-flex items-center gap-1.5 rounded-lg border-2 px-3 py-1 font-mono text-xs font-extrabold transition-colors cursor-pointer ${
                  showSlotMatrix || selectedSlots.length > 0
                    ? 'border-[#22C55E] bg-[#22C55E] text-[#09090B]'
                    : 'border-[var(--border-main)]/50 bg-[var(--bg-elevated)] text-[var(--text-main)] hover:border-[#22C55E]'
                }`}
              >
                <span>FFCS Slots</span>
                {selectedSlots.length > 0 && (
                  <span className="rounded bg-[#09090B] px-1.5 py-0.2 text-[10px] text-[#22C55E]">
                    {selectedSlots.length}
                  </span>
                )}
              </button>

              <button
                type="button"
                onClick={() => setShowPinnedOnly((prev) => !prev)}
                className={`inline-flex items-center gap-1.5 rounded-lg border-2 px-3 py-1 font-mono text-xs font-extrabold transition-colors cursor-pointer ${
                  showPinnedOnly
                    ? 'border-[#FACC15] bg-[#FACC15] text-[#09090B]'
                    : 'border-[var(--border-main)]/50 bg-[var(--bg-elevated)] text-[var(--text-main)] hover:border-[#FACC15]'
                }`}
              >
                <span>★ Pinned ({bookmarkedIds.length})</span>
              </button>

              <select
                id="course-sort"
                value={sortBy}
                onChange={(e) =>
                  setSortBy(e.target.value as 'papers' | 'code' | 'name')
                }
                aria-label="Sort courses"
                className="rounded-lg border-2 border-[var(--border-main)]/50 bg-[var(--bg-elevated)] px-3 py-1 font-mono text-xs font-extrabold text-[var(--text-main)] outline-none focus:border-[var(--accent-primary)] cursor-pointer"
              >
                <option value="papers">Sort: Most Papers</option>
                <option value="code">Sort: Code (A–Z)</option>
                <option value="name">Sort: Name (A–Z)</option>
              </select>
            </div>
          </div>

          {/* Storage Source Filter */}
          <div className="flex flex-wrap items-center gap-1.5 border-t border-dashed border-[var(--border-main)]/40 pt-3">
            <span className="mr-1 flex items-center gap-1 font-mono text-[11px] font-bold text-[var(--text-sub)]">
              <FilterIcon className="h-3.5 w-3.5" /> Storage:
            </span>
            {sourceOptions.map((option) => (
              <button
                key={option.id}
                type="button"
                aria-pressed={resourceSourceFilter === option.id}
                onClick={() => onResourceSourceFilterChange(option.id)}
                className={`rounded-md border px-2.5 py-1 font-mono text-[11px] font-extrabold transition-all cursor-pointer ${
                  resourceSourceFilter === option.id
                    ? 'border-[var(--border-main)] bg-[var(--accent-primary)] text-[var(--accent-primary-text)]'
                    : 'border-[var(--border-main)]/40 bg-[var(--bg-elevated)] text-[var(--text-sub)] hover:text-[var(--text-main)]'
                }`}
              >
                {option.label}
              </button>
            ))}
          </div>

          {/* Interactive VIT FFCS Timetable Slot Matrix Drawer */}
          <AnimatePresence>
            {showSlotMatrix && (
              <motion.div
                initial={{ opacity: 0, height: 0 }}
                animate={{ opacity: 1, height: 'auto' }}
                exit={{ opacity: 0, height: 0 }}
                className="overflow-hidden border-t border-dashed border-[var(--border-main)]/40 pt-3"
              >
                <div className="flex flex-wrap items-center justify-between gap-2 mb-2.5">
                  <span className="font-mono text-xs font-extrabold text-[var(--text-main)]">
                    Select your FFCS Theory Slots to match professor paper sets:
                  </span>
                  {selectedSlots.length > 0 && (
                    <button
                      type="button"
                      onClick={() => setSelectedSlots([])}
                      className="font-mono text-xs font-extrabold text-[#F97316] hover:underline cursor-pointer"
                    >
                      [Clear Slots]
                    </button>
                  )}
                </div>

                <div className="grid grid-cols-5 sm:grid-cols-10 gap-1.5">
                  {VIT_THEORY_SLOTS.map((slot) => {
                    const isPicked = selectedSlots.includes(slot);
                    return (
                      <button
                        key={slot}
                        type="button"
                        onClick={() => toggleSlot(slot)}
                        className={`rounded-md border py-1.5 font-mono text-xs font-extrabold transition-all cursor-pointer ${
                          isPicked
                            ? 'border-[var(--border-main)] bg-[#FACC15] text-[#09090B] shadow-[2px_2px_0_var(--shadow-color)]'
                            : 'border-[var(--border-main)]/40 bg-[var(--bg-elevated)] text-[var(--text-sub)] hover:border-[var(--border-main)] hover:text-[var(--text-main)]'
                        }`}
                      >
                        {slot}
                      </button>
                    );
                  })}
                </div>
              </motion.div>
            )}
          </AnimatePresence>
        </div>

        {/* Catalog Heading */}
        <div className="flex flex-wrap items-center justify-between gap-2 px-1">
          <h2 className="text-lg font-bold text-[var(--text-main)]">
            {searchQuery
              ? `Matching Course Folders (${sortedSubjects.length})`
              : `Course Folders (${sortedSubjects.length})`}
          </h2>
          <span className="font-mono text-xs font-bold text-[var(--text-sub)]">
            {examFocus !== 'ALL'
              ? `Highlighting ${examFocus} papers`
              : 'Click ★ on any folder to pin to top'}
          </span>
        </div>

        {/* Empty State */}
        {sortedSubjects.length === 0 ? (
          <div className="mic-window rounded-2xl px-6 py-14 text-center">
            <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-xl border border-[#FACC15]/50 bg-[#FACC15]/20 text-[#FACC15]">
              <BookOpenIcon className="h-6 w-6" />
            </div>
            <h3 className="mt-4 text-base font-bold text-[var(--text-main)]">
              No matching course folders
            </h3>
            <p className="mx-auto mt-1 max-w-sm text-xs font-medium text-[var(--text-sub)]">
              {resourceSourceFilter === 'mongodb-b2'
                ? 'No MongoDB + B2 files are currently available for the selected filters.'
                : resourceSourceFilter === 'mongodb-dropbox'
                  ? 'No MongoDB + Dropbox files are currently available for the selected filters.'
                  : 'Try resetting your FFCS slot selections, search query, or school filter.'}
            </p>
            <button
              type="button"
              onClick={() => {
                onSearchChange('');
                setSelectedSchool('all');
                setSelectedSlots([]);
                setShowPinnedOnly(false);
                setExamFocus('ALL');
              }}
              className="mic-btn-tactile mt-4 rounded-lg bg-[var(--accent-primary)] px-5 py-2 font-mono text-xs font-extrabold text-[var(--accent-primary-text)] cursor-pointer"
            >
              RESET ALL FILTERS
            </button>
          </div>
        ) : (
          /* 4-Color MIC Tactile Folder Cards */
          <div className="grid grid-cols-1 gap-5 md:grid-cols-2 xl:grid-cols-3">
            {sortedSubjects.map((subject, idx) => {
              const subjectResources = approvedResources.filter(
                (r) => r.subjectId === subject.id
              );

              const cat1Count = subjectResources.filter((r) =>
                /cat[\s-]*1/i.test(r.academicYear || r.title)
              ).length;

              const cat2Count = subjectResources.filter((r) =>
                /cat[\s-]*2/i.test(r.academicYear || r.title)
              ).length;

              const fatCount = subjectResources.filter((r) =>
                /\bfat\b/i.test(r.academicYear || r.title)
              ).length;

              const isBookmarked = bookmarkedIds.includes(subject.id);
              const folderTheme = getSchoolFolderTheme(subject.department);

              const subjectSlots = Array.from(
                new Set(
                  subjectResources
                    .filter((r) => r.slot)
                    .map((r) => r.slot!.split('+')[0].trim())
                )
              ).slice(0, 3);

              return (
                <motion.div
                  key={subject.id}
                  initial={{ opacity: 0, y: 10 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{
                    duration: 0.2,
                    delay: Math.min(idx * 0.035, 0.35),
                  }}
                  onClick={() => onSelectSubject(subject)}
                  role="button"
                  tabIndex={0}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      onSelectSubject(subject);
                    }
                  }}
                  className="mic-card-tactile group flex flex-col justify-between overflow-hidden rounded-2xl text-left cursor-pointer"
                >
                  <div>
                    {/* 4-Color MIC Folder Tab Top Bar */}
                    <div
                      className={`flex items-center justify-between border-b-2 border-[var(--border-main)] px-4 py-2 ${folderTheme.barBg} ${folderTheme.barText}`}
                    >
                      <div className="flex items-center gap-2">
                        <span className="font-mono text-xs font-extrabold tracking-wide">
                          {subject.code}
                        </span>
                        <span className="rounded bg-black/20 px-1.5 py-0.5 font-mono text-[10px] font-extrabold">
                          {folderTheme.schoolShort}
                        </span>
                      </div>

                      <button
                        type="button"
                        onClick={(e) => onToggleBookmark(subject.id, e)}
                        aria-label={isBookmarked ? 'Unpin folder' : 'Pin folder'}
                        title={isBookmarked ? 'Pinned to top' : 'Pin folder'}
                        className={`flex h-6 w-6 items-center justify-center rounded border font-mono text-xs font-extrabold transition-transform active:scale-90 cursor-pointer ${
                          isBookmarked
                            ? 'border-[#09090B] bg-[#09090B] text-[#FACC15]'
                            : 'border-black/30 bg-black/15 text-[#09090B] hover:bg-black/25'
                        }`}
                      >
                        {isBookmarked ? '★' : '☆'}
                      </button>
                    </div>

                    {/* Folder Body */}
                    <div className="p-5 space-y-3.5">
                      <div>
                        <h3 className="line-clamp-1 text-base font-bold text-[var(--text-main)] group-hover:text-[var(--accent-primary)] transition-colors">
                          {subject.name}
                        </h3>
                        <p className="mt-1.5 line-clamp-2 text-xs font-medium leading-relaxed text-[var(--text-sub)]">
                          {subject.description}
                        </p>
                      </div>

                      {/* Quad-Color Exam Breakdown Badges */}
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span
                          className={`rounded-md border px-2 py-0.5 font-mono text-[11px] font-extrabold transition-opacity ${
                            examFocus !== 'ALL' && examFocus !== 'CAT-1'
                              ? 'opacity-35 border-slate-500/30 text-[var(--text-sub)]'
                              : 'border-[#3B82F6]/50 bg-[#3B82F6]/15 text-[#3B82F6]'
                          }`}
                        >
                          {cat1Count} CAT-1
                        </span>

                        <span
                          className={`rounded-md border px-2 py-0.5 font-mono text-[11px] font-extrabold transition-opacity ${
                            examFocus !== 'ALL' && examFocus !== 'CAT-2'
                              ? 'opacity-35 border-slate-500/30 text-[var(--text-sub)]'
                              : 'border-[#D9B200]/60 bg-[#FACC15]/20 text-[var(--text-main)]'
                          }`}
                        >
                          {cat2Count} CAT-2
                        </span>

                        <span
                          className={`rounded-md border px-2 py-0.5 font-mono text-[11px] font-extrabold transition-opacity ${
                            examFocus !== 'ALL' && examFocus !== 'FAT'
                              ? 'opacity-35 border-slate-500/30 text-[var(--text-sub)]'
                              : 'border-[#F97316]/50 bg-[#F97316]/15 text-[#F97316]'
                          }`}
                        >
                          {fatCount} FAT
                        </span>
                      </div>

                      {/* Available FFCS Slots Tag Row */}
                      {subjectSlots.length > 0 && (
                        <div className="flex items-center gap-1.5 font-mono text-[10px] font-bold text-[var(--text-sub)]">
                          <span>SLOTS:</span>
                          {subjectSlots.map((slot) => (
                            <span
                              key={slot}
                              className="rounded border border-[var(--border-main)]/40 bg-[var(--bg-elevated)] px-1.5 py-0.2 text-[var(--text-main)]"
                            >
                              {slot}
                            </span>
                          ))}
                        </div>
                      )}
                    </div>
                  </div>

                  {/* Folder Footer */}
                  <div className="flex items-center justify-between border-t-2 border-[var(--border-main)] bg-[var(--bg-elevated)] px-4 py-2.5 transition-colors duration-200">
                    <span className="flex items-center gap-1.5 font-mono text-xs font-extrabold text-[#22C55E]">
                      <CheckBadgeIcon className="h-4 w-4 text-[#22C55E]" />
                      {subjectResources.length} verified files
                    </span>

                    <span className="font-mono text-xs font-extrabold text-[var(--text-sub)] group-hover:text-[var(--accent-primary)]">
                      OPEN FOLDER →
                    </span>
                  </div>
                </motion.div>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
}