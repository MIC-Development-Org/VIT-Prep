'use client';

import React from 'react';
import { UserRole } from '@/types';
import {
  UploadCloudIcon,
  ShieldCheckIcon,
  SearchIcon,
} from './icons';
import { MicHexLogo } from './MicHexLogo';

interface NavbarProps {
  currentRole: UserRole;
  onRoleChange: (role: UserRole) => void;
  activeTab: 'browse' | 'my-uploads' | 'moderator' | 'admin';
  onTabChange: (tab: 'browse' | 'my-uploads' | 'moderator' | 'admin') => void;
  onOpenUpload: () => void;
  pendingReviewCount: number;
  myUploadsCount: number;
  onOpenSearch: () => void;
  theme: 'dark' | 'light';
  onToggleTheme: () => void;
}

export function Navbar({
  currentRole,
  onRoleChange,
  activeTab,
  onTabChange,
  onOpenUpload,
  pendingReviewCount,
  myUploadsCount,
  onOpenSearch,
  theme,
  onToggleTheme,
}: NavbarProps) {
  const roles: { role: UserRole; label: string }[] = [
    { role: 'student', label: 'Student' },
    { role: 'contributor', label: 'Contributor' },
    { role: 'moderator', label: 'Moderator' },
    { role: 'admin', label: 'Admin' },
  ];

  const handleRoleChange = (role: UserRole) => {
    onRoleChange(role);
    if (role === 'moderator') onTabChange('moderator');
    else if (role === 'admin') onTabChange('admin');
    else if (role === 'contributor') onTabChange('my-uploads');
    else onTabChange('browse');
  };

  const navClass = (tab: string) =>
    `relative inline-flex items-center gap-1.5 rounded-lg px-3.5 py-1.5 text-xs font-extrabold transition-all duration-150 cursor-pointer ${
      activeTab === tab
        ? 'bg-[var(--accent-primary)] text-[var(--accent-primary-text)]'
        : 'text-[var(--text-sub)] hover:bg-[var(--bg-elevated)] hover:text-[var(--text-main)]'
    }`;

  const showReview = currentRole === 'moderator' || currentRole === 'admin';

  return (
    <header className="sticky top-0 z-40 w-full border-b-2 border-[var(--border-main)] bg-[var(--bg-surface)]/95 backdrop-blur-xl transition-colors duration-200">
      {/* 4-Color MIC Signature Top Bar */}
      <div className="grid grid-cols-4 h-1.5 w-full">
        <div className="bg-[#F97316]" />
        <div className="bg-[#FACC15]" />
        <div className="bg-[#3B82F6]" />
        <div className="bg-[#22C55E]" />
      </div>

      {/* Telemetry & Role Switcher Strip */}
      <div className="bg-[var(--bg-strip)] text-amber-100 border-b border-[var(--border-strip)]">
        <div className="mx-auto flex max-w-7xl items-center justify-between gap-3 px-4 py-1.5 sm:px-6">
          <div className="flex min-w-0 items-center gap-2.5">
            <span className="inline-flex items-center gap-1.5 rounded bg-[#22C55E]/20 border border-[#22C55E]/40 px-2 py-0.5 font-mono text-[10px] font-bold tracking-wider text-[#4ADE80]">
              <span className="h-1.5 w-1.5 rounded-full bg-[#4ADE80] animate-pulse" />
              SYS://MIC-VAULT
            </span>
            <span className="hidden truncate font-mono text-[11px] text-slate-300 sm:inline">
              VIT CHENNAI / VELLORE • AY 2026–27 EXAM ARCHIVE
            </span>
          </div>

          {/* Role Switcher */}
          <div className="flex shrink-0 items-center gap-2">
            <span className="hidden font-mono text-[10px] font-bold tracking-widest text-slate-300 md:inline">
              MODE:
            </span>
            <div
              className="flex items-center gap-0.5 rounded-md border border-white/20 bg-black/30 p-0.5"
              role="group"
              aria-label="Switch user role"
            >
              {roles.map((r) => (
                <button
                  key={r.role}
                  type="button"
                  onClick={() => handleRoleChange(r.role)}
                  className={`rounded px-2.5 py-0.5 font-mono text-[10px] font-bold transition-colors cursor-pointer sm:text-[11px] ${
                    currentRole === r.role
                      ? 'bg-[#F97316] text-[#141417]'
                      : 'text-slate-300 hover:text-white'
                  }`}
                  aria-pressed={currentRole === r.role}
                >
                  {r.label}
                </button>
              ))}
            </div>
          </div>
        </div>
      </div>

      {/* Main Navigation */}
      <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-3 px-4 py-3 sm:px-6">
        {/* Brand Logo */}
        <button
          type="button"
          onClick={() => onTabChange('browse')}
          className="group flex shrink-0 items-center gap-3 text-left cursor-pointer"
          aria-label="Go to Course Catalog"
        >
          <div className="flex h-10 w-10 items-center justify-center rounded-xl border-2 border-[var(--border-main)] bg-[var(--bg-elevated)] shadow-[2px_2px_0_var(--shadow-color)] transition-all duration-150 group-hover:-translate-y-0.5">
            <MicHexLogo className="h-7 w-7" />
          </div>

          <div>
            <div className="flex items-center gap-2">
              <span
                style={{ fontFamily: 'var(--font-pixelify), monospace' }}
                className="text-xl font-bold tracking-tight text-[var(--text-main)]"
              >
                VIT-Prep
              </span>
            </div>
            <p className="font-mono text-[10px] font-bold uppercase tracking-wider text-[var(--text-sub)]">
              MIC Student Exam Desk
            </p>
          </div>
        </button>

        {/* Desktop Navigation */}
        <nav className="hidden items-center gap-1.5 lg:flex" aria-label="Main navigation">
          <button
            type="button"
            onClick={() => onTabChange('browse')}
            className={navClass('browse')}
          >
            Course Folders
          </button>

          <button
            type="button"
            onClick={() => onTabChange('my-uploads')}
            className={navClass('my-uploads')}
          >
            My Uploads
            {myUploadsCount > 0 && (
              <span className="rounded border border-current/40 px-1.5 py-0.2 font-mono text-[10px] font-bold">
                {myUploadsCount}
              </span>
            )}
          </button>

          {showReview && (
            <button
              type="button"
              onClick={() => onTabChange('moderator')}
              className={navClass('moderator')}
            >
              <ShieldCheckIcon className="h-4 w-4" />
              Review Queue
              {pendingReviewCount > 0 && (
                <span className="rounded bg-[#F97316] px-1.5 py-0.2 font-mono text-[10px] font-bold text-[#141417]">
                  {pendingReviewCount}
                </span>
              )}
            </button>
          )}

          {currentRole === 'admin' && (
            <button
              type="button"
              onClick={() => onTabChange('admin')}
              className={navClass('admin')}
            >
              Admin Catalog
            </button>
          )}
        </nav>

        {/* Actions: Theme Toggle, Ctrl+K Search, Upload */}
        <div className="flex shrink-0 items-center gap-2">
          {/* Theme Toggle Switch */}
          <button
            type="button"
            onClick={onToggleTheme}
            title={
              theme === 'dark'
                ? 'Switch to Ice & Navy Light Theme'
                : 'Switch to Carbon Dark Theme'
            }
            aria-label="Toggle color theme"
            className="mic-btn-tactile inline-flex h-9 items-center gap-1.5 rounded-lg bg-[var(--bg-elevated)] px-3 font-mono text-xs font-extrabold text-[var(--text-main)] cursor-pointer"
          >
            <span>{theme === 'dark' ? '☀️' : '🌙'}</span>
            <span className="hidden md:inline">
              {theme === 'dark' ? 'Ice Light' : 'Carbon Dark'}
            </span>
          </button>

          <button
            type="button"
            onClick={onOpenSearch}
            className="flex h-9 items-center gap-2 rounded-lg border-2 border-[var(--border-main)] bg-[var(--bg-elevated)] px-3 text-xs font-bold text-[var(--text-sub)] transition-colors hover:text-[var(--text-main)] sm:w-44 cursor-pointer"
            aria-label="Open quick search"
          >
            <SearchIcon className="h-3.5 w-3.5 shrink-0 text-[var(--accent-primary)]" />
            <span className="hidden sm:inline">Quick jump...</span>
            <kbd className="ml-auto hidden rounded border border-[var(--border-main)] bg-[var(--bg-surface)] px-1.5 py-0.5 font-mono text-[10px] font-bold text-[var(--text-main)] sm:inline">
              Ctrl K
            </kbd>
          </button>

          <button
            type="button"
            onClick={onOpenUpload}
            className="mic-btn-tactile inline-flex h-9 items-center gap-2 rounded-lg bg-[#22C55E] px-3.5 text-xs font-extrabold text-[#09090B] hover:bg-[#4ADE80] cursor-pointer"
          >
            <UploadCloudIcon className="h-4 w-4" />
            <span className="hidden sm:inline">Upload PYQ</span>
          </button>
        </div>

        {/* Mobile Navigation */}
        <nav
          className="flex w-full items-center gap-1.5 overflow-x-auto border-t border-[var(--border-main)]/30 pt-2.5 lg:hidden"
          aria-label="Mobile navigation"
        >
          <button
            type="button"
            onClick={() => onTabChange('browse')}
            className={`${navClass('browse')} shrink-0`}
          >
            Folders
          </button>
          <button
            type="button"
            onClick={() => onTabChange('my-uploads')}
            className={`${navClass('my-uploads')} shrink-0`}
          >
            My Uploads ({myUploadsCount})
          </button>
          {showReview && (
            <button
              type="button"
              onClick={() => onTabChange('moderator')}
              className={`${navClass('moderator')} shrink-0`}
            >
              Review ({pendingReviewCount})
            </button>
          )}
          {currentRole === 'admin' && (
            <button
              type="button"
              onClick={() => onTabChange('admin')}
              className={`${navClass('admin')} shrink-0`}
            >
              Admin
            </button>
          )}
        </nav>
      </div>
    </header>
  );
}