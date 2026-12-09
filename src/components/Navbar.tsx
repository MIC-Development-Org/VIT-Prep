'use client';

import React from 'react';
import Link from 'next/link';
import { signIn, signOut } from 'next-auth/react';
import { UserRole, ThemeMode } from '@/types';
import { MicHexLogo } from './MicHexLogo';
import { ShieldCheckIcon, UploadCloudIcon } from './icons';

interface NavbarProps {
  currentRole: UserRole | null;
  currentUserName?: string | null;
  activeTab: 'browse' | 'my-uploads' | 'moderator' | 'admin';
  onTabChange: (tab: 'browse' | 'my-uploads' | 'moderator' | 'admin') => void;
  onOpenUpload?: () => void;
  pendingReviewCount: number;
  myUploadsCount?: number;
  onOpenQuickJump?: () => void;
  theme: ThemeMode;
  onToggleTheme: () => void;
  isSubpage?: boolean;
}

export function Navbar({
  currentRole,
  currentUserName,
  activeTab,
  onTabChange,
  onOpenUpload,
  pendingReviewCount,
  myUploadsCount = 0,
  onOpenQuickJump,
  theme,
  onToggleTheme,
  isSubpage = false,
}: NavbarProps) {
  const [signInError, setSignInError] = React.useState<string | null>(null);

  const handleGoogleSignIn = async () => {
    setSignInError(null);
    try {
      await signIn('google');
    } catch (error) {
      console.error('Unable to start Google sign-in.', error);
      setSignInError('Unable to start Google sign-in. Please try again.');
    }
  };

  return (
    <header className="sticky top-0 z-40 border-b-2 border-[var(--border-main)] bg-[var(--bg-surface)] transition-colors">
      {/* 4-Color MIC Top Accent Strip */}
      <div className="grid grid-cols-4 h-1.5 w-full">
        <div className="bg-[#F97316]" />
        <div className="bg-[#FACC15]" />
        <div className="bg-[#3B82F6]" />
        <div className="bg-[#22C55E]" />
      </div>

      {/* Top System Telemetry & Identity Bar */}
      <div className="border-b border-[var(--border-main)]/40 bg-[var(--bg-elevated)] px-4 sm:px-6 py-2">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-2 text-xs">
          <div className="flex items-center gap-2.5 font-mono text-[11px] font-bold text-[var(--text-sub)]">
            <span className="inline-flex items-center gap-1.5 text-[var(--text-main)] font-extrabold">
              <span className="h-2 w-2 rounded-full bg-[#22C55E]" />
              SYS://MIC-VAULT
            </span>
            <span className="hidden sm:inline">•</span>
            <span className="hidden sm:inline">
              VIT CHENNAI / VELLORE • AY 2026–27 EXAM ARCHIVE
            </span>
          </div>

          <div className="flex items-center gap-3 font-mono text-[11px] font-bold text-[var(--text-sub)]">
            <span>
              {currentRole
                ? `Signed in${currentUserName ? ` as ${currentUserName}` : ''}`
                : 'Guest access'}
            </span>
            {currentRole && (
              <button
                type="button"
                onClick={() => void signOut({ callbackUrl: '/' })}
                className="rounded-md border border-[var(--border-main)]/60 bg-[var(--bg-surface)] px-2.5 py-0.5 font-mono text-[11px] font-extrabold text-[var(--text-main)] hover:border-[#F97316] hover:text-[#F97316] transition-colors cursor-pointer"
              >
                Sign out
              </button>
            )}
          </div>
        </div>
      </div>

      {/* Main Navigation Row */}
      <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-3 px-4 sm:px-6 py-3.5">
        {/* Brand Identity */}
        <button
          type="button"
          onClick={() => onTabChange('browse')}
          className="flex items-center gap-3 text-left group cursor-pointer"
        >
          <div className="flex h-11 w-11 items-center justify-center rounded-xl border-2 border-[var(--border-main)] bg-[var(--bg-elevated)] shadow-[3px_3px_0_var(--shadow-color)] group-hover:-translate-x-0.5 group-hover:-translate-y-0.5 transition-transform">
            <MicHexLogo className="h-8 w-8" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <span className="font-pixel text-lg sm:text-xl font-bold tracking-tight text-[var(--text-main)]">
                VIT-Prep
              </span>
            </div>
            <p className="font-mono text-[11px] font-semibold text-[var(--text-sub)]">
              MIC Student Exam Desk
            </p>
          </div>
        </button>

        {/* Nav Links */}
        <nav className="hidden md:flex items-center gap-1.5 rounded-xl border-2 border-[var(--border-main)] bg-[var(--bg-elevated)] p-1">
          {isSubpage ? (
            <Link
              href="/"
              className="rounded-lg px-3.5 py-1.5 font-mono text-xs font-extrabold transition-colors text-[var(--text-sub)] hover:text-[var(--text-main)]"
            >
              Course Folders
            </Link>
          ) : (
            <button
              type="button"
              onClick={() => onTabChange('browse')}
              className={`rounded-lg px-3.5 py-1.5 font-mono text-xs font-extrabold transition-colors cursor-pointer ${
                activeTab === 'browse'
                  ? 'bg-[var(--accent-primary)] text-[var(--accent-primary-text)]'
                  : 'text-[var(--text-sub)] hover:text-[var(--text-main)]'
              }`}
            >
              Course Folders
            </button>
          )}

          {currentRole && !isSubpage && (
            <button
              type="button"
              onClick={() => onTabChange('my-uploads')}
              className={`rounded-lg px-3.5 py-1.5 font-mono text-xs font-extrabold transition-colors cursor-pointer ${
                activeTab === 'my-uploads'
                  ? 'bg-[var(--accent-primary)] text-[var(--accent-primary-text)]'
                  : 'text-[var(--text-sub)] hover:text-[var(--text-main)]'
              }`}
            >
              My Uploads
              {myUploadsCount > 0 && (
                <span className="ml-1.5 rounded bg-[var(--bg-surface)] px-1.5 py-0.2 font-mono text-[10px] font-extrabold text-[var(--text-main)]">
                  {myUploadsCount}
                </span>
              )}
            </button>
          )}

          {(currentRole === 'moderator' || currentRole === 'admin') && (
            <Link
              href="/moderator"
              className={`rounded-lg px-3.5 py-1.5 font-mono text-xs font-extrabold transition-colors inline-flex items-center gap-1.5 ${
                activeTab === 'moderator'
                  ? 'bg-[var(--accent-primary)] text-[var(--accent-primary-text)]'
                  : 'text-[var(--text-sub)] hover:text-[var(--text-main)]'
              }`}
            >
              <ShieldCheckIcon className="w-3.5 h-3.5" />
              Moderator Queue
              {pendingReviewCount > 0 && (
                <span className="ml-1 rounded bg-[#F97316] px-1.5 py-0.2 font-mono text-[10px] font-extrabold text-[#09090B]">
                  {pendingReviewCount}
                </span>
              )}
            </Link>
          )}

          {currentRole === 'admin' && (
            <Link
              href="/admin"
              className={`rounded-lg px-3.5 py-1.5 font-mono text-xs font-extrabold transition-colors ${
                activeTab === 'admin'
                  ? 'bg-[var(--accent-primary)] text-[var(--accent-primary-text)]'
                  : 'text-[var(--text-sub)] hover:text-[var(--text-main)]'
              }`}
            >
              Admin Catalog
            </Link>
          )}
        </nav>

        {/* Right Action Controls: Sign in, Theme Toggle, Ctrl+K Quick Jump, Upload */}
        <div className="flex items-center gap-2 sm:gap-2.5">
          {!currentRole && (
            <div className="flex flex-col items-end gap-1">
              <button
                type="button"
                onClick={handleGoogleSignIn}
                className="mic-btn-tactile inline-flex items-center gap-1.5 rounded-lg bg-[var(--bg-elevated)] px-3 py-2 font-mono text-xs font-extrabold text-[var(--text-main)] cursor-pointer"
              >
                Sign in with Google
              </button>
              {signInError && (
                <span className="text-[11px] text-rose-500" role="alert">
                  {signInError}
                </span>
              )}
            </div>
          )}

          <button
            type="button"
            onClick={onToggleTheme}
            className="mic-btn-tactile inline-flex items-center gap-1.5 rounded-lg bg-[var(--bg-elevated)] px-3 py-2 font-mono text-xs font-extrabold text-[var(--text-main)] cursor-pointer"
            title="Switch between Carbon Obsidian Dark and Ice & Navy Light"
          >
            <span>{theme === 'dark' ? '☀️' : '🌙'}</span>
            <span className="hidden sm:inline">
              {theme === 'dark' ? 'Ice Light' : 'Carbon Dark'}
            </span>
          </button>

          {onOpenQuickJump && (
            <button
              type="button"
              onClick={onOpenQuickJump}
              className="mic-btn-tactile inline-flex items-center gap-2 rounded-lg bg-[var(--bg-elevated)] px-3 py-2 font-mono text-xs font-bold text-[var(--text-sub)] hover:text-[var(--text-main)] cursor-pointer"
              title="Quick jump to any subject (Ctrl + K)"
            >
              <span>🔍</span>
              <span className="hidden lg:inline">Quick jump...</span>
              <kbd className="rounded border border-[var(--border-main)]/50 bg-[var(--bg-surface)] px-1.5 py-0.5 text-[10px] font-extrabold text-[var(--text-main)]">
                Ctrl K
              </kbd>
            </button>
          )}

          {currentRole && onOpenUpload && (
            <button
              type="button"
              onClick={onOpenUpload}
              className="mic-btn-tactile inline-flex items-center gap-1.5 rounded-lg bg-[#22C55E] px-3.5 py-2 font-mono text-xs font-extrabold text-[#09090B] hover:bg-[#4ADE80] cursor-pointer"
            >
              <UploadCloudIcon className="h-4 w-4" />
              <span className="hidden sm:inline">Upload Resource</span>
              <span className="sm:hidden">Upload</span>
            </button>
          )}
        </div>
      </div>
    </header>
  );
}
