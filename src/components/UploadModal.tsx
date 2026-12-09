'use client';

import React, { useEffect, useRef, useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { Subject, ResourceType, Resource, FileFormat } from '@/types';
import { CloseIcon, UploadCloudIcon, CheckBadgeIcon } from './icons';

interface UploadModalProps {
  isOpen: boolean;
  onClose: () => void;
  subjects: Subject[];
  initialSubjectId?: string;
  initialModuleNumber?: number;
  onUploadSuccess: (newResource: Resource) => void;
}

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
    initialSubjectId || subjects[0]?.id || ''
  );
  const [moduleNumber, setModuleNumber] = useState<number>(initialModuleNumber || 1);
  const [resourceType, setResourceType] = useState<ResourceType>('Notes');
  const [academicYear, setAcademicYear] = useState<string>('Fall 2024-25 FAT');
  const [slot, setSlot] = useState<string>('A1 + TA1');
  const [uploaderName, setUploaderName] = useState<string>('Rohan Sharma');
  const [uploaderRegNo, setUploaderRegNo] = useState<string>('22BCE1042');
  const [uploaderEmail, setUploaderEmail] = useState<string>('rohan.sharma2022@vitstudent.ac.in');

  const [selectedFile, setSelectedFile] = useState<{
    name: string;
    size: string;
    format: FileFormat;
  } | null>(null);

  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const fileInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!isOpen) return;

    setTitle('');
    setDescription('');
    setSelectedSubjectId(initialSubjectId || subjects[0]?.id || '');
    setModuleNumber(initialModuleNumber ?? 1);
    setResourceType('Notes');
    setAcademicYear('Fall 2024-25 FAT');
    setSlot('A1 + TA1');
    setUploaderName('Rohan Sharma');
    setUploaderRegNo('22BCE1042');
    setUploaderEmail('rohan.sharma2022@vitstudent.ac.in');
    setSelectedFile(null);
    setIsSubmitting(false);
    setError(null);

    if (fileInputRef.current) {
      fileInputRef.current.value = '';
    }
  }, [isOpen, initialSubjectId, initialModuleNumber, subjects]);

  const currentSubject = subjects.find((s) => s.id === selectedSubjectId);

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    setError(null);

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
    setSelectedFile({ name: file.name, size: sizeMB, format });
  };

  const handleSubmit = (e: React.FormEvent) => {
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

    if (
      !uploaderEmail.endsWith('@vitstudent.ac.in') &&
      !uploaderEmail.endsWith('@vit.ac.in')
    ) {
      setError('Upload is restricted to verified VIT accounts (@vitstudent.ac.in or @vit.ac.in).');
      return;
    }

    setIsSubmitting(true);

    setTimeout(() => {
      const subject = subjects.find((s) => s.id === selectedSubjectId) || subjects[0];

      const newResource: Resource = {
        id: `res-upload-${Date.now()}`,
        title,
        description,
        subjectId: subject.id,
        subjectCode: subject.code,
        subjectName: subject.name,
        moduleNumber,
        resourceType,
        academicYear: resourceType === 'PYQ' ? academicYear : undefined,
        slot: resourceType === 'PYQ' ? slot : undefined,
        uploaderName,
        uploaderRegNo,
        uploaderEmail,
        createdAt: new Date().toISOString(),
        fileFormat: selectedFile.format,
        fileSize: selectedFile.size,
        fileUrl: `/uploads/${selectedFile.name}`,
        downloadCount: 0,
        status: 'PENDING',
        isVerified: false,
      };

      onUploadSuccess(newResource);
      setIsSubmitting(false);
      onClose();
    }, 500);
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
                    Contributions go to the MIC Moderator Queue before publishing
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
                <label className="font-bold text-[var(--text-main)] block">
                  Subject / Course
                </label>

                <select
                  value={selectedSubjectId}
                  onChange={(e) => setSelectedSubjectId(e.target.value)}
                  className="w-full rounded-xl border-2 border-[var(--border-main)]/60 bg-[var(--bg-elevated)] p-2.5 text-xs font-bold text-[var(--text-main)] focus:border-[var(--accent-primary)] focus:outline-hidden cursor-pointer"
                >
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

              {/* Contributor Credentials */}
              <div className="p-3.5 bg-[var(--bg-elevated)] rounded-xl border border-[var(--border-main)]/50 space-y-2.5">
                <div className="flex items-center justify-between">
                  <span className="font-bold text-[var(--text-main)]">
                    Contributor Credentials
                  </span>

                  <span className="text-[10px] font-extrabold text-[#22C55E] bg-[#22C55E]/15 border border-[#22C55E]/40 px-2.5 py-0.5 rounded font-mono">
                    VIT Verified Account
                  </span>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                  <input
                    type="text"
                    value={uploaderName}
                    onChange={(e) => setUploaderName(e.target.value)}
                    placeholder="Full Name"
                    className="rounded-lg border border-[var(--border-main)]/60 p-2 text-xs text-[var(--text-main)] bg-[var(--bg-surface)]"
                  />

                  <input
                    type="text"
                    value={uploaderRegNo}
                    onChange={(e) => setUploaderRegNo(e.target.value)}
                    placeholder="Reg No (e.g. 22BCE1042)"
                    className="rounded-lg border border-[var(--border-main)]/60 p-2 text-xs text-[var(--text-main)] bg-[var(--bg-surface)] font-mono uppercase"
                  />

                  <input
                    type="email"
                    value={uploaderEmail}
                    onChange={(e) => setUploaderEmail(e.target.value)}
                    placeholder="@vitstudent.ac.in"
                    className="rounded-lg border border-[var(--border-main)]/60 p-2 text-xs text-[var(--text-main)] bg-[var(--bg-surface)]"
                  />
                </div>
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
                  disabled={isSubmitting}
                  className="mic-btn-tactile inline-flex items-center gap-2 rounded-lg bg-[#22C55E] px-5 py-2 font-mono text-xs font-extrabold text-[#09090B] hover:bg-[#4ADE80] disabled:opacity-50 cursor-pointer"
                >
                  {isSubmitting ? 'Uploading...' : 'Submit to Queue'}
                </button>
              </div>
            </form>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
}