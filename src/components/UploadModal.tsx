'use client';

import React, { useState } from 'react';
import {
  ResourceSource,
  Subject,
  ResourceType,
  Resource,
  FileFormat,
} from '@/types';
import { isResourceId, resourceDownloadPath } from '@/lib/resource-url';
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

  if (!isOpen) return null;

  const currentSubject = subjects.find((s) => s.id === selectedSubjectId);

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    setError(null);
    setSelectedFile(null);
    const file = e.target.files?.[0];
    if (!file) return;

    // Validate size (25MB limit)
    const maxSizeBytes = 25 * 1024 * 1024;
    if (file.size > maxSizeBytes) {
      setError('File exceeds 25 MB limit. Please compress your PDF or choose a smaller file.');
      return;
    }

    // Determine format
    const ext = file.name.split('.').pop()?.toLowerCase();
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

    const subject = subjects.find((item) => item.id === selectedSubjectId);
    if (!subject) {
      setError('Please select a valid subject.');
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
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-xs animate-in fade-in duration-200">
      <div className="relative flex flex-col w-full max-w-2xl max-h-[92vh] bg-white rounded-3xl shadow-2xl overflow-hidden border border-slate-200">
        {/* Modal Header */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-slate-200 bg-slate-50">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-blue-600 text-white shadow-xs">
              <UploadCloudIcon className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-base font-bold text-slate-900">Upload Study Resource</h2>
              <p className="text-xs text-slate-500">
                New files are saved as unpublished drafts
              </p>
            </div>
          </div>

          <button
            onClick={onClose}
            className="p-2 text-slate-400 hover:text-slate-700 rounded-xl hover:bg-slate-200 transition-colors"
          >
            <CloseIcon className="w-5 h-5" />
          </button>
        </div>

        {/* Modal Form */}
        <form onSubmit={handleSubmit} className="flex-1 overflow-y-auto p-6 space-y-4 text-xs">
          {error && (
            <div className="rounded-xl bg-rose-50 border border-rose-200 p-3 text-rose-700 font-medium">
              {error}
            </div>
          )}

          <div className="space-y-1.5">
            <label className="font-semibold text-slate-700 block">
              Storage destination
            </label>
            <select
              value={uploadSource}
              onChange={(event) =>
                setUploadSource(event.target.value as ResourceSource)
              }
              disabled={isSubmitting}
              className="w-full rounded-xl border border-slate-200 p-2.5 text-xs text-slate-900"
            >
              <option value="mongodb-b2">MongoDB + B2 (default)</option>
              <option value="mongodb-dropbox">MongoDB + Dropbox</option>
            </select>
          </div>

          {/* File Upload Zone */}
          <div className="space-y-1.5">
            <label className="font-semibold text-slate-700 block">
              Resource File (Max 25 MB: PDF, PPTX, DOCX, Images) <span className="text-rose-500">*</span>
            </label>
            <div className="relative border-2 border-dashed border-slate-300 rounded-2xl p-5 text-center hover:border-blue-500 transition-colors bg-slate-50/50">
              <input
                type="file"
                onChange={handleFileChange}
                accept=".pdf,.ppt,.pptx,.doc,.docx,.png,.jpg,.jpeg,.webp"
                className="absolute inset-0 w-full h-full opacity-0 cursor-pointer"
              />
              {selectedFile ? (
                <div className="flex items-center justify-center gap-3 text-emerald-700 font-semibold">
                  <CheckBadgeIcon className="w-5 h-5 text-emerald-600" />
                  <span>
                    {selectedFile.name} ({selectedFile.size})
                  </span>
                  <span className="text-xs text-blue-600 underline cursor-pointer">Change</span>
                </div>
              ) : (
                <div className="space-y-1">
                  <UploadCloudIcon className="w-8 h-8 text-slate-400 mx-auto" />
                  <p className="font-semibold text-slate-700">Click to upload or drag and drop</p>
                  <p className="text-[11px] text-slate-400">PDF, PPTX, DOCX, or scanned notes images</p>
                </div>
              )}
            </div>
          </div>

          {/* Title */}
          <div className="space-y-1.5">
            <label className="font-semibold text-slate-700 block">
              Resource Title <span className="text-rose-500">*</span>
            </label>
            <input
              type="text"
              required
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="e.g. Module 3 Graph Algorithms & Shortest Path Handout"
              className="w-full rounded-xl border border-slate-200 p-2.5 text-xs text-slate-900 focus:border-blue-500 focus:outline-hidden"
            />
          </div>

          {/* Subject Selection */}
          <div className="space-y-1.5">
            <label className="font-semibold text-slate-700 block">Subject / Course</label>
            <select
              value={selectedSubjectId}
              onChange={(e) => setSelectedSubjectId(e.target.value)}
              className="w-full rounded-xl border border-slate-200 p-2.5 text-xs text-slate-900 focus:border-blue-500 focus:outline-hidden"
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
              <label className="font-semibold text-slate-700 block">Module (1 to 5)</label>
              <select
                value={moduleNumber}
                onChange={(e) => setModuleNumber(Number(e.target.value))}
                className="w-full rounded-xl border border-slate-200 p-2.5 text-xs text-slate-900 focus:border-blue-500 focus:outline-hidden"
              >
                {[1, 2, 3, 4, 5].map((m) => {
                  const modData = currentSubject?.modules.find((mod) => mod.moduleNumber === m);
                  return (
                    <option key={m} value={m}>
                      Module {m}: {modData ? modData.title : `Topic Block ${m}`}
                    </option>
                  );
                })}
              </select>
            </div>

            <div className="space-y-1.5">
              <label className="font-semibold text-slate-700 block">Resource Type</label>
              <select
                value={resourceType}
                onChange={(e) => setResourceType(e.target.value as ResourceType)}
                className="w-full rounded-xl border border-slate-200 p-2.5 text-xs text-slate-900 focus:border-blue-500 focus:outline-hidden"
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
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 p-3 bg-rose-50/50 rounded-xl border border-rose-100">
              <div className="space-y-1.5">
                <label className="font-semibold text-rose-900 block">Exam Term & Year</label>
                <input
                  type="text"
                  value={academicYear}
                  onChange={(e) => setAcademicYear(e.target.value)}
                  placeholder="e.g. Fall 2024-25 FAT or Winter 2023-24 CAT-1"
                  className="w-full rounded-xl border border-rose-200 bg-white p-2.5 text-xs text-slate-900"
                />
              </div>
              <div className="space-y-1.5">
                <label className="font-semibold text-rose-900 block">Slot (Optional)</label>
                <input
                  type="text"
                  value={slot}
                  onChange={(e) => setSlot(e.target.value)}
                  placeholder="e.g. A1 + TA1"
                  className="w-full rounded-xl border border-rose-200 bg-white p-2.5 text-xs text-slate-900"
                />
              </div>
            </div>
          )}

          {/* Description */}
          <div className="space-y-1.5">
            <label className="font-semibold text-slate-700 block">
              Description & Topics Covered
            </label>
            <textarea
              rows={2}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Briefly state key topics, professors covered, or solved questions included..."
              className="w-full rounded-xl border border-slate-200 p-2.5 text-xs text-slate-900 focus:border-blue-500 focus:outline-hidden"
            />
          </div>

          {/* Action buttons */}
          <div className="pt-2 flex items-center justify-end gap-3 border-t border-slate-200">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-xl text-xs font-semibold text-slate-600 hover:bg-slate-100"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={isSubmitting}
              className="inline-flex items-center gap-2 rounded-xl bg-blue-600 px-5 py-2.5 text-xs font-bold text-white shadow-sm hover:bg-blue-700 disabled:opacity-50 transition-all"
            >
              {isSubmitting ? 'Saving...' : 'Save Draft'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
