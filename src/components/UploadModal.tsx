'use client';

import React, { useEffect, useRef, useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import {
  ResourceSource,
  Subject,
  ResourceType,
  Resource,
  FileFormat,
} from '@/types';
import { isResourceId, resourceDownloadPath } from '@/lib/resource-url';
import { extractTextFromFile } from '@/lib/file-text-extractor';
import {
  matchSubjectFromText,
  type SubjectMatchResult,
} from '@/lib/ocr-subject-matcher';
import { CloseIcon, UploadCloudIcon, CheckBadgeIcon } from './icons';

interface UploadModalProps {
  isOpen: boolean;
  onClose: () => void;
  subjects: Subject[];
  initialSubjectId?: string;
  initialModuleNumber?: number;
  onUploadSuccess: (newResource: Resource) => void;
}

type SubjectDetectionState =
  | { status: 'idle' }
  | { status: 'scanning' }
  | {
      status: 'matched';
      subjectCode: string;
      matchedBy: SubjectMatchResult['matchedBy'];
    }
  | { status: 'unmatched' };

const MATCH_REASON_LABELS: Record<SubjectMatchResult['matchedBy'], string> = {
  code: 'course code',
  name: 'course title',
  tokens: 'topic keywords',
  filename: 'filename',
};

export function UploadModal({
  isOpen,
  onClose,
  subjects,
  initialSubjectId,
  initialModuleNumber,
  onUploadSuccess,
}: UploadModalProps) {
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [selectedSubjectId, setSelectedSubjectId] = useState<string>(
    initialSubjectId || ''
  );
  const [moduleNumber, setModuleNumber] = useState<number>(initialModuleNumber || 1);
  const [resourceType, setResourceType] = useState<ResourceType>('Notes');
  const [uploadSource, setUploadSource] =
    useState<ResourceSource>('mongodb-b2');
  const [academicYear, setAcademicYear] = useState<string>('Fall 2024-25 FAT');
  const [slot, setSlot] = useState<string>('A1 + TA1');
  const [selectedFile, setSelectedFile] = useState<{
    file: File;
    name: string;
    size: string;
    format: FileFormat;
  } | null>(null);

  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [detectionState, setDetectionState] = useState<SubjectDetectionState>({
    status: 'idle',
  });

  const fileInputRef = useRef<HTMLInputElement>(null);
  const scanAbortRef = useRef<AbortController | null>(null);
  const hasManualSubjectSelectionRef = useRef(false);

  useEffect(() => {
    if (!isOpen) {
      scanAbortRef.current?.abort();
      scanAbortRef.current = null;
      return;
    }

    scanAbortRef.current?.abort();
    scanAbortRef.current = null;
    hasManualSubjectSelectionRef.current = false;

    void Promise.resolve().then(() => {
      setTitle('');
      setDescription('');
      setSelectedSubjectId(initialSubjectId || '');
      setModuleNumber(initialModuleNumber ?? 1);
      setResourceType('Notes');
      setAcademicYear('Fall 2024-25 FAT');
      setSlot('A1 + TA1');
      setSelectedFile(null);
      setIsSubmitting(false);
      setError(null);
      setDetectionState({ status: 'idle' });

      if (fileInputRef.current) {
        fileInputRef.current.value = '';
      }
    });
  }, [isOpen, initialSubjectId, initialModuleNumber, subjects]);

  useEffect(() => {
    return () => {
      scanAbortRef.current?.abort();
    };
  }, []);

  const currentSubject = subjects.find((s) => s.id === selectedSubjectId);

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    setError(null);
    setSelectedFile(null);
    scanAbortRef.current?.abort();
    scanAbortRef.current = null;
    setDetectionState({ status: 'idle' });

    const file = e.target.files?.[0];
    if (!file) return;

    const maxSizeBytes = 25 * 1024 * 1024;
    if (file.size > maxSizeBytes) {
      setSelectedFile(null);
      e.target.value = '';
      setError('File exceeds 25 MB limit. Please compress your PDF or choose a smaller file.');
      return;
    }

    const ext = file.name.split('.').pop()?.toLowerCase();
    const supportedExtensions = [
      'pdf',
      'ppt',
      'pptx',
      'doc',
      'docx',
      'png',
      'jpg',
      'jpeg',
      'webp',
    ];

    if (!supportedExtensions.includes(ext || '')) {
      setSelectedFile(null);
      e.target.value = '';
      setError('Unsupported file type. Please choose a PDF, PPT, DOC, or image file.');
      return;
    }

    let format: FileFormat = 'pdf';
    if (ext === 'pptx' || ext === 'ppt') format = 'pptx';
    else if (ext === 'docx' || ext === 'doc') format = 'docx';
    else if (['png', 'jpg', 'jpeg', 'webp'].includes(ext || '')) format = 'image';

    const sizeMB = (file.size / (1024 * 1024)).toFixed(1) + ' MB';
    setSelectedFile({
      file,
      name: file.name,
      size: sizeMB,
      format,
    });

    hasManualSubjectSelectionRef.current = false;
    if (!initialSubjectId) {
      setSelectedSubjectId('');
    }

    const controller = new AbortController();
    scanAbortRef.current = controller;
    setDetectionState({ status: 'scanning' });

    void (async () => {
      let extractedText = '';
      try {
        extractedText = await extractTextFromFile(file, {
          signal: controller.signal,
        });
      } catch (scanError) {
        if (
          controller.signal.aborted ||
          (scanError instanceof DOMException && scanError.name === 'AbortError')
        ) {
          return;
        }
        // Fall back to filename matching when OCR/PDF parsing fails.
        extractedText = '';
      }

      if (controller.signal.aborted) return;

      const match = matchSubjectFromText(extractedText, file.name, subjects);
      if (match) {
        if (!hasManualSubjectSelectionRef.current) {
          setSelectedSubjectId(match.subject.id);
        }
        setDetectionState({
          status: 'matched',
          subjectCode: match.subject.code,
          matchedBy: match.matchedBy,
        });
      } else {
        if (!hasManualSubjectSelectionRef.current && !initialSubjectId) {
          setSelectedSubjectId('');
        }
        setDetectionState({ status: 'unmatched' });
      }
    })();
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    if (!title.trim()) {
      setError('Please provide a descriptive resource title.');
      return;
    }

    if (!selectedFile) {
      setError('Please attach a study resource file (PDF, PPT, DOC, or Image).');
      return;
    }

    if (!selectedSubjectId) {
      setError('Please choose the course before uploading.');
      return;
    }

    const subject = subjects.find((item) => item.id === selectedSubjectId);
    if (!subject) {
      setError('Please choose a valid course.');
      return;
    }

    setIsSubmitting(true);
    try {
      const formData = new FormData();
      formData.set('file', selectedFile.file);
      formData.set('title', title);
      formData.set('description', description);
      formData.set('subjectId', subject.id);
      formData.set('subjectCode', subject.code);
      formData.set('subjectName', subject.name);
      formData.set('moduleNumber', String(moduleNumber));
      formData.set('resourceType', resourceType);
      formData.set('source', uploadSource);
      formData.set('academicYear', resourceType === 'PYQ' ? academicYear : '');
      formData.set('slot', resourceType === 'PYQ' ? slot : '');

      const endpoint =
        uploadSource === 'mongodb-dropbox'
          ? '/api/mongodb-dropbox/upload'
          : '/api/upload/file';
      const response = await fetch(endpoint, {
        method: 'POST',
        body: formData,
      });
      const result: unknown = await response.json();
      if (!response.ok) {
        const message =
          result &&
          typeof result === 'object' &&
          'error' in result &&
          typeof result.error === 'string'
            ? result.error
            : 'File upload failed.';
        throw new Error(message);
      }

      if (
        !result ||
        typeof result !== 'object' ||
        !('id' in result) ||
        typeof result.id !== 'string' ||
        !isResourceId(result.id) ||
        !('source' in result) ||
        result.source !== uploadSource ||
        !('fileUrl' in result) ||
        typeof result.fileUrl !== 'string' ||
        result.fileUrl !== resourceDownloadPath(result.id, 'PV', uploadSource) ||
        !('createdAt' in result) ||
        typeof result.createdAt !== 'string' ||
        !('uploaderName' in result) ||
        typeof result.uploaderName !== 'string' ||
        !('uploaderEmail' in result) ||
        typeof result.uploaderEmail !== 'string' ||
        !('status' in result) ||
        result.status !== 'DFT'
      ) {
        throw new Error('Upload returned invalid resource metadata.');
      }

      const newResource: Resource = {
        id: result.id,
        source: uploadSource,
        title: title.trim(),
        description,
        subjectId: subject.id,
        subjectCode: subject.code,
        subjectName: subject.name,
        moduleNumber,
        resourceType,
        academicYear: resourceType === 'PYQ' ? academicYear : undefined,
        slot: resourceType === 'PYQ' ? slot : undefined,
        uploaderName: result.uploaderName,
        uploaderRegNo: '',
        uploaderEmail: result.uploaderEmail,
        createdAt: result.createdAt,
        fileFormat: selectedFile.format,
        fileSize: selectedFile.size,
        fileUrl: result.fileUrl,
        downloadCount: 0,
        status: 'DFT',
        isVerified: false,
        isMine: true,
      };

      onUploadSuccess(newResource);
      onClose();
    } catch (uploadError) {
      setError(
        uploadError instanceof Error
          ? uploadError.message
          : 'File upload failed.',
      );
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <AnimatePresence>
      {isOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.16 }}
            onClick={onClose}
            className="fixed inset-0 bg-black/70 backdrop-blur-xs"
          />

          <motion.div
            initial={{ opacity: 0, scale: 0.95, y: 12 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.96, y: 8 }}
            transition={{ type: 'spring', stiffness: 440, damping: 30 }}
            className="mic-window relative z-10 flex flex-col w-full max-w-2xl max-h-[92vh] rounded-2xl overflow-hidden"
          >
            {/* Modal Header */}
            <div className="flex items-center justify-between px-6 py-4 border-b-2 border-[var(--border-main)] bg-[var(--bg-elevated)]">
              <div className="flex items-center gap-3">
                <div className="flex h-10 w-10 items-center justify-center rounded-xl border-2 border-[var(--border-main)] bg-[#22C55E] text-[#09090B]">
                  <UploadCloudIcon className="w-5 h-5" />
                </div>

                <div>
                  <h2 className="text-base font-bold text-[var(--text-main)]">
                    Upload Study Resource
                  </h2>
                  <p className="text-xs text-[var(--text-sub)]">
                    New files are saved as unpublished drafts
                  </p>
                </div>
              </div>

              <button
                type="button"
                onClick={onClose}
                className="p-2 text-[var(--text-sub)] hover:text-[var(--text-main)] rounded-lg bg-[var(--bg-surface)] border-2 border-[var(--border-main)] cursor-pointer"
              >
                <CloseIcon className="w-5 h-5" />
              </button>
            </div>

            {/* Modal Form */}
            <form
              onSubmit={handleSubmit}
              className="flex-1 overflow-y-auto p-6 space-y-4 text-xs"
            >
              {error && (
                <div className="rounded-xl bg-[#F97316]/15 border-2 border-[#F97316] p-3.5 text-[#F97316] font-bold">
                  {error}
                </div>
              )}

              <div className="space-y-1.5">
                <label className="font-bold text-[var(--text-main)] block">
                  Storage destination
                </label>
                <select
                  value={uploadSource}
                  onChange={(event) =>
                    setUploadSource(event.target.value as ResourceSource)
                  }
                  disabled={isSubmitting}
                  className="w-full rounded-xl border-2 border-[var(--border-main)]/60 bg-[var(--bg-elevated)] p-2.5 text-xs font-bold text-[var(--text-main)]"
                >
                  <option value="mongodb-b2">MongoDB + B2 (default)</option>
                  <option value="mongodb-dropbox">MongoDB + Dropbox</option>
                </select>
              </div>

              {/* File Upload Zone */}
              <div className="space-y-1.5">
                <label className="font-bold text-[var(--text-main)] block">
                  Resource File (Max 25 MB: PDF, PPTX, DOCX, Images){' '}
                  <span className="text-[#F97316]">*</span>
                </label>

                <div className="relative border-2 border-dashed border-[var(--border-main)] rounded-xl p-5 text-center hover:border-[var(--accent-primary)] transition-colors bg-[var(--bg-elevated)]">
                  <input
                    ref={fileInputRef}
                    type="file"
                    onChange={handleFileChange}
                    accept=".pdf,.ppt,.pptx,.doc,.docx,.png,.jpg,.jpeg,.webp"
                    className="absolute inset-0 w-full h-full opacity-0 cursor-pointer"
                  />

                  {selectedFile ? (
                    <div className="flex items-center justify-center gap-2.5 text-[#22C55E] font-bold">
                      <CheckBadgeIcon className="w-5 h-5" />
                      <span className="font-mono">
                        {selectedFile.name} ({selectedFile.size})
                      </span>
                      <span className="text-xs text-[var(--accent-primary)] underline cursor-pointer">
                        Change
                      </span>
                    </div>
                  ) : (
                    <div className="space-y-1">
                      <UploadCloudIcon className="w-8 h-8 text-[var(--accent-primary)] mx-auto" />
                      <p className="font-bold text-[var(--text-main)]">
                        Click to upload or drag and drop
                      </p>
                      <p className="text-[11px] text-[var(--text-sub)]">
                        PDF, PPTX, DOCX, or scanned notes images
                      </p>
                    </div>
                  )}
                </div>
              </div>

              {/* Title */}
              <div className="space-y-1.5">
                <label className="font-bold text-[var(--text-main)] block">
                  Resource Title <span className="text-[#F97316]">*</span>
                </label>

                <input
                  type="text"
                  required
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="e.g. Module 3 Graph Algorithms & Shortest Path Handout"
                  className="w-full rounded-xl border-2 border-[var(--border-main)]/60 bg-[var(--bg-elevated)] p-2.5 text-xs font-medium text-[var(--text-main)] focus:border-[var(--accent-primary)] focus:outline-hidden"
                />
              </div>

              {/* Subject Selection */}
              <div className="space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <label className="font-bold text-[var(--text-main)] block">
                    Subject / Course <span className="text-[#F97316]">*</span>
                  </label>

                  {detectionState.status === 'scanning' && (
                    <span className="text-[11px] font-semibold text-[var(--accent-primary)]">
                      Scanning file for course...
                    </span>
                  )}
                  {detectionState.status === 'matched' && (
                    <span className="text-[11px] font-semibold text-[#22C55E]">
                      Auto-selected {detectionState.subjectCode} (via{' '}
                      {MATCH_REASON_LABELS[detectionState.matchedBy]})
                    </span>
                  )}
                  {detectionState.status === 'unmatched' && (
                    <span className="text-[11px] font-semibold text-[#F97316]">
                      Course not detected — please choose manually
                    </span>
                  )}
                </div>

                <select
                  required
                  value={selectedSubjectId}
                  onChange={(e) => {
                    hasManualSubjectSelectionRef.current = true;
                    setSelectedSubjectId(e.target.value);
                  }}
                  className="w-full rounded-xl border-2 border-[var(--border-main)]/60 bg-[var(--bg-elevated)] p-2.5 text-xs font-bold text-[var(--text-main)] focus:border-[var(--accent-primary)] focus:outline-hidden cursor-pointer"
                >
                  <option value="">Choose the course</option>
                  {subjects.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.code} - {s.name}
                    </option>
                  ))}
                </select>
              </div>

              {/* Module & Resource Type */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <label className="font-bold text-[var(--text-main)] block">
                    Module (1 to 5)
                  </label>

                  <select
                    value={moduleNumber}
                    onChange={(e) => setModuleNumber(Number(e.target.value))}
                    className="w-full rounded-xl border-2 border-[var(--border-main)]/60 bg-[var(--bg-elevated)] p-2.5 text-xs font-bold text-[var(--text-main)] focus:border-[var(--accent-primary)] focus:outline-hidden cursor-pointer"
                  >
                    {[1, 2, 3, 4, 5].map((m) => {
                      const modData = currentSubject?.modules.find(
                        (mod) => mod.moduleNumber === m
                      );
                      return (
                        <option key={m} value={m}>
                          Module {m}: {modData ? modData.title : `Topic Block ${m}`}
                        </option>
                      );
                    })}
                  </select>
                </div>

                <div className="space-y-1.5">
                  <label className="font-bold text-[var(--text-main)] block">
                    Resource Type
                  </label>

                  <select
                    value={resourceType}
                    onChange={(e) =>
                      setResourceType(e.target.value as ResourceType)
                    }
                    className="w-full rounded-xl border-2 border-[var(--border-main)]/60 bg-[var(--bg-elevated)] p-2.5 text-xs font-bold text-[var(--text-main)] focus:border-[var(--accent-primary)] focus:outline-hidden cursor-pointer"
                  >
                    <option value="Notes">Notes (Handwritten / Digital)</option>
                    <option value="PPT">PPT / Faculty Slides</option>
                    <option value="Tutorial Sheet">Tutorial Sheet</option>
                    <option value="PYQ">Previous-Year Question Paper (PYQ)</option>
                  </select>
                </div>
              </div>

              {/* PYQ-specific Fields */}
              {resourceType === 'PYQ' && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 p-3.5 bg-[#F97316]/10 rounded-xl border border-[#F97316]/40">
                  <div className="space-y-1.5">
                    <label className="font-bold text-[#F97316] block">
                      Exam Term &amp; Year
                    </label>

                    <input
                      type="text"
                      value={academicYear}
                      onChange={(e) => setAcademicYear(e.target.value)}
                      placeholder="e.g. Fall 2024-25 FAT or Winter 2023-24 CAT-1"
                      className="w-full rounded-xl border border-[var(--border-main)]/60 bg-[var(--bg-surface)] p-2.5 text-xs font-medium text-[var(--text-main)]"
                    />
                  </div>

                  <div className="space-y-1.5">
                    <label className="font-bold text-[#F97316] block">
                      Slot (Optional)
                    </label>

                    <input
                      type="text"
                      value={slot}
                      onChange={(e) => setSlot(e.target.value)}
                      placeholder="e.g. A1 + TA1"
                      className="w-full rounded-xl border border-[var(--border-main)]/60 bg-[var(--bg-surface)] p-2.5 font-mono text-xs font-bold text-[var(--text-main)]"
                    />
                  </div>
                </div>
              )}

              {/* Description */}
              <div className="space-y-1.5">
                <label className="font-bold text-[var(--text-main)] block">
                  Description &amp; Topics Covered
                </label>

                <textarea
                  rows={2}
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  placeholder="Briefly state key topics, professors covered, or solved questions included..."
                  className="w-full rounded-xl border-2 border-[var(--border-main)]/60 bg-[var(--bg-elevated)] p-2.5 text-xs text-[var(--text-main)] focus:border-[var(--accent-primary)] focus:outline-hidden"
                />
              </div>

              {/* Action buttons */}
              <div className="pt-3 flex items-center justify-end gap-2.5 border-t border-[var(--border-main)]/40">
                <button
                  type="button"
                  onClick={onClose}
                  className="px-4 py-2 rounded-lg border border-[var(--border-main)]/50 bg-[var(--bg-elevated)] font-mono text-xs font-bold text-[var(--text-sub)] hover:text-[var(--text-main)] cursor-pointer"
                >
                  Cancel
                </button>

                <button
                  type="submit"
                  disabled={
                    isSubmitting ||
                    detectionState.status === 'scanning' ||
                    !selectedSubjectId
                  }
                  className="mic-btn-tactile inline-flex items-center gap-2 rounded-lg bg-[#22C55E] px-5 py-2 font-mono text-xs font-extrabold text-[#09090B] hover:bg-[#4ADE80] disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer"
                >
                  {isSubmitting
                    ? 'Saving...'
                    : detectionState.status === 'scanning'
                      ? 'Scanning...'
                      : 'Save Draft'}
                </button>
              </div>
            </form>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
}