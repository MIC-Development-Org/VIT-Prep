'use client';

import React, { useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { Resource, UserReport } from '@/types';
import { CloseIcon, FlagIcon } from './icons';

interface ReportModalProps {
  resource: Resource | null;
  onClose: () => void;
  onSubmitReport: (
    resource: Resource,
    reason: UserReport['reason'],
    notes: string,
  ) => Promise<void>;
}

export function ReportModal({
  resource,
  onClose,
  onSubmitReport,
}: ReportModalProps) {
  const [reason, setReason] =
    useState<UserReport['reason']>('INCORRECT_CONTENT');
  const [notes, setNotes] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!resource) return;
    setError(null);
    setIsSubmitting(true);
    try {
      await onSubmitReport(resource, reason, notes.trim());
      setNotes('');
      onClose();
    } catch (submitError) {
      setError(
        submitError instanceof Error
          ? submitError.message
          : 'Unable to submit report.',
      );
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <AnimatePresence>
      {resource && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.15 }}
            onClick={onClose}
            className="fixed inset-0 bg-black/70 backdrop-blur-xs"
          />

          <motion.div
            initial={{ opacity: 0, scale: 0.95, y: 10 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.96, y: 8 }}
            transition={{ type: 'spring', stiffness: 440, damping: 30 }}
            className="mic-window relative z-10 w-full max-w-md rounded-2xl p-6 space-y-4"
          >
            <div className="flex items-center justify-between border-b-2 border-[var(--border-main)] pb-3">
              <div className="flex items-center gap-2.5">
                <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-[#F97316]/20 border border-[#F97316] text-[#F97316]">
                  <FlagIcon className="w-4 h-4" />
                </div>
                <h3 className="text-base font-bold text-[var(--text-main)]">
                  Report Resource
                </h3>
              </div>
              <button
                type="button"
                onClick={onClose}
                className="p-1.5 rounded-lg bg-[var(--bg-elevated)] border border-[var(--border-main)] text-[var(--text-sub)] hover:text-[var(--text-main)] cursor-pointer"
              >
                <CloseIcon className="w-4 h-4" />
              </button>
            </div>

            <p className="text-xs leading-relaxed text-[var(--text-sub)]">
              Reports are routed directly to the MIC Moderator Queue for swift
              review and correction.
            </p>

            <form onSubmit={handleSubmit} className="space-y-3 text-xs">
              <div>
                <span className="font-bold text-[var(--text-main)]">
                  Flagged Resource:
                </span>
                <div className="mt-1 p-2.5 rounded-xl bg-[var(--bg-elevated)] border border-[var(--border-main)]/50 text-[var(--text-main)] font-bold truncate">
                  {resource.title} ({resource.subjectCode})
                </div>
              </div>

              <div className="space-y-1">
                <label className="font-bold text-[var(--text-main)]">
                  Reason for Report
                </label>
                <select
                  value={reason}
                  onChange={(e) =>
                    setReason(e.target.value as UserReport['reason'])
                  }
                  className="w-full rounded-xl border-2 border-[var(--border-main)]/60 p-2.5 text-xs font-bold text-[var(--text-main)] bg-[var(--bg-elevated)] focus:border-[var(--accent-primary)] focus:outline-hidden cursor-pointer"
                >
                  <option value="INCORRECT_CONTENT">
                    Incorrect Syllabus or Outdated Info
                  </option>
                  <option value="DUPLICATE">
                    Duplicate of Existing Resource
                  </option>
                  <option value="WRONG_TAGGING">
                    Wrong Module / Course Code Tagged
                  </option>
                  <option value="INAPPROPRIATE">
                    Inappropriate / Unrelated Content
                  </option>
                </select>
              </div>

              <div className="space-y-1">
                <label className="font-bold text-[var(--text-main)]">
                  Detailed Notes
                </label>
                <textarea
                  rows={3}
                  required
                  maxLength={2000}
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="Explain what is inaccurate or duplicate so moderators can verify..."
                  className="w-full rounded-xl border-2 border-[var(--border-main)]/60 p-2.5 text-xs text-[var(--text-main)] bg-[var(--bg-elevated)] focus:border-[var(--accent-primary)] focus:outline-hidden"
                />
              </div>

              {error && (
                <p role="alert" className="text-rose-500 font-semibold">
                  {error}
                </p>
              )}

              <div className="flex items-center justify-end gap-2 pt-2 border-t border-[var(--border-main)]/40">
                <button
                  type="button"
                  onClick={onClose}
                  className="px-4 py-2 rounded-lg border border-[var(--border-main)]/50 bg-[var(--bg-elevated)] font-mono font-bold text-[var(--text-sub)] hover:text-[var(--text-main)] cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isSubmitting || !notes.trim()}
                  className="mic-btn-tactile px-4 py-2 bg-[#F97316] text-[#09090B] font-mono font-extrabold rounded-lg cursor-pointer disabled:opacity-50"
                >
                  {isSubmitting ? 'Submitting…' : 'Submit Report'}
                </button>
              </div>
            </form>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
}
