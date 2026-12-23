'use client';

import React, { useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { Subject } from '@/types';
import { AcademicCapIcon, CloseIcon } from './icons';

interface AdminCatalogProps {
  subjects: Subject[];
  onAddSubject: (newSubject: Subject) => void;
  onDeleteSubject: (subjectId: string) => void;
}

export function AdminCatalog({
  subjects,
  onAddSubject,
  onDeleteSubject,
}: AdminCatalogProps) {
  const [activeTab, setActiveTab] = useState<'catalog' | 'roles'>('catalog');
  const [isAddModalOpen, setIsAddModalOpen] = useState(false);

  const [code, setCode] = useState('');
  const [name, setName] = useState('');
  const [semester, setSemester] = useState<number>(3);
  const [credits, setCredits] = useState<number>(4);
  const [department, setDepartment] = useState('SCOPE (Computer Science)');
  const [description, setDescription] = useState('');

  const [moderators, setModerators] = useState([
    { id: 'mod-1', name: 'Tanmay Kulkarni', regNo: '22BCSE0892', assignedSubject: 'Operating Systems (BCSE301L)' },
    { id: 'mod-2', name: 'Priya Sundaram', regNo: '21BCE0451', assignedSubject: 'Data Structures (BCSE202L)' },
    { id: 'mod-3', name: 'Kavya Raman', regNo: '22BCE2410', assignedSubject: 'DBMS (BCSE302L)' },
  ]);

  const [newModName, setNewModName] = useState('');
  const [newModRegNo, setNewModRegNo] = useState('');
  const [newModSubject, setNewModSubject] = useState(subjects[0]?.name || '');

  const handleCreateSubject = (e: React.FormEvent) => {
    e.preventDefault();
    if (!code.trim() || !name.trim()) return;

    const newSubj: Subject = {
      id: code.toLowerCase().replace(/\s+/g, '-'),
      code: code.toUpperCase().trim(),
      name: name.trim(),
      semester,
      credits,
      department,
      description: description.trim() || 'Curriculum subject covering theory and applications.',
      modules: [
        { id: `${code}-m1`, moduleNumber: 1, title: 'Foundations & Principles', topics: ['Overview', 'Key Theorems', 'Definitions'] },
        { id: `${code}-m2`, moduleNumber: 2, title: 'Intermediate Analysis', topics: ['Algorithms', 'Models', 'Techniques'] },
        { id: `${code}-m3`, moduleNumber: 3, title: 'Core Implementations', topics: ['Core Design', 'Case Studies', 'Proofs'] },
        { id: `${code}-m4`, moduleNumber: 4, title: 'Advanced Systems', topics: ['Optimization', 'System Nuances', 'Performance'] },
        { id: `${code}-m5`, moduleNumber: 5, title: 'Applications & Emerging Trends', topics: ['Modern Standards', 'Project Scope', 'Future Topics'] },
      ],
    };

    onAddSubject(newSubj);
    setIsAddModalOpen(false);
    setCode('');
    setName('');
    setDescription('');
  };

  const handleAddModerator = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newModName.trim() || !newModRegNo.trim()) return;

    setModerators((prev) => [
      ...prev,
      {
        id: `mod-${Date.now()}`,
        name: newModName.trim(),
        regNo: newModRegNo.toUpperCase().trim(),
        assignedSubject: newModSubject,
      },
    ]);
    setNewModName('');
    setNewModRegNo('');
  };

  const handleRemoveModerator = (id: string) => {
    setModerators((prev) => prev.filter((m) => m.id !== id));
  };

  return (
    <div className="space-y-6">
      {/* Header Window */}
      <div className="mic-window rounded-2xl p-6 sm:p-8">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="space-y-2">
            <div className="inline-flex items-center gap-1.5 rounded-md border border-[#3B82F6]/50 bg-[#3B82F6]/15 px-3 py-1 font-mono text-xs font-extrabold text-[#3B82F6]">
              <AcademicCapIcon className="w-4 h-4" />
              MIC ADMIN &amp; CATALOG MANAGEMENT
            </div>
            <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-[var(--text-main)]">
              Curriculum Catalog &amp; Roles
            </h1>
            <p className="text-xs sm:text-sm text-[var(--text-sub)]">
              Create courses, configure module syllabi, and assign moderator review permissions.
            </p>
          </div>

          <button
            type="button"
            onClick={() => setIsAddModalOpen(true)}
            className="mic-btn-tactile inline-flex items-center gap-2 rounded-lg bg-[#22C55E] px-5 py-2.5 font-mono text-xs font-extrabold text-[#09090B] self-start sm:self-auto cursor-pointer"
          >
            + Add New Course
          </button>
        </div>
      </div>

      {/* Tabs */}
      <div className="inline-flex flex-wrap items-center gap-1.5 rounded-xl border-2 border-[var(--border-main)] bg-[var(--bg-surface)] p-1.5">
        {[
          { id: 'catalog', label: `Subject Catalog (${subjects.length})` },
          { id: 'roles', label: `Moderator Assignments (${moderators.length})` },
        ].map((tab) => {
          const isActive = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveTab(tab.id as 'catalog' | 'roles')}
              className={`rounded-lg px-4 py-1.5 font-mono text-xs font-extrabold transition-colors cursor-pointer ${
                isActive
                  ? 'bg-[var(--accent-primary)] text-[var(--accent-primary-text)]'
                  : 'text-[var(--text-sub)] hover:text-[var(--text-main)]'
              }`}
            >
              {tab.label}
            </button>
          );
        })}
      </div>

      {/* TAB 1: SUBJECT CATALOG */}
      {activeTab === 'catalog' && (
        <div className="mic-window rounded-2xl overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs text-[var(--text-sub)]">
              <thead className="bg-[var(--bg-elevated)] border-b-2 border-[var(--border-main)] text-[var(--text-main)] font-mono font-extrabold uppercase tracking-wider">
                <tr>
                  <th className="px-4 py-3">Course Code</th>
                  <th className="px-4 py-3">Subject Name</th>
                  <th className="px-4 py-3">Semester</th>
                  <th className="px-4 py-3">Credits</th>
                  <th className="px-4 py-3">Modules</th>
                  <th className="px-4 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--border-main)]/30">
                {subjects.map((sub) => (
                  <tr key={sub.id} className="hover:bg-[var(--bg-elevated)]">
                    <td className="px-4 py-3 font-mono font-extrabold text-[var(--accent-primary)]">
                      {sub.code}
                    </td>
                    <td className="px-4 py-3 font-bold text-[var(--text-main)]">{sub.name}</td>
                    <td className="px-4 py-3">Semester {sub.semester}</td>
                    <td className="px-4 py-3 font-mono">{sub.credits}</td>
                    <td className="px-4 py-3">
                      <span className="rounded border border-[var(--border-main)]/40 bg-[var(--bg-elevated)] px-2.5 py-0.5 font-mono font-bold text-[var(--text-main)]">
                        {sub.modules.length} modules
                      </span>
                    </td>
                    <td className="px-4 py-3 text-right">
                      <button
                        type="button"
                        onClick={() => onDeleteSubject(sub.id)}
                        className="font-mono text-[#F97316] hover:underline font-extrabold cursor-pointer"
                      >
                        Remove
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* TAB 2: ROLES */}
      {activeTab === 'roles' && (
        <div className="space-y-5">
          <div className="mic-window rounded-2xl p-5 space-y-4">
            <h3 className="text-sm font-bold text-[var(--text-main)]">
              Assign New Moderator
            </h3>
            <form onSubmit={handleAddModerator} className="grid grid-cols-1 sm:grid-cols-4 gap-3 text-xs">
              <input
                type="text"
                required
                placeholder="Student Name"
                value={newModName}
                onChange={(e) => setNewModName(e.target.value)}
                className="rounded-xl border-2 border-[var(--border-main)]/60 bg-[var(--bg-elevated)] p-2.5 text-[var(--text-main)] focus:outline-hidden"
              />
              <input
                type="text"
                required
                placeholder="Reg No (e.g. 22BCE1280)"
                value={newModRegNo}
                onChange={(e) => setNewModRegNo(e.target.value)}
                className="rounded-xl border-2 border-[var(--border-main)]/60 bg-[var(--bg-elevated)] p-2.5 font-mono uppercase text-[var(--text-main)] focus:outline-hidden"
              />
              <select
                value={newModSubject}
                onChange={(e) => setNewModSubject(e.target.value)}
                className="rounded-xl border-2 border-[var(--border-main)]/60 bg-[var(--bg-elevated)] p-2.5 font-bold text-[var(--text-main)] focus:outline-hidden cursor-pointer"
              >
                {subjects.map((s) => (
                  <option key={s.id} value={`${s.name} (${s.code})`}>
                    {s.code} - {s.name}
                  </option>
                ))}
              </select>
              <button
                type="submit"
                className="mic-btn-tactile rounded-lg bg-[var(--accent-primary)] font-mono font-extrabold text-[var(--accent-primary-text)] px-4 py-2.5 cursor-pointer"
              >
                Assign Moderator
              </button>
            </form>
          </div>

          <div className="mic-window rounded-2xl overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs text-[var(--text-sub)]">
                <thead className="bg-[var(--bg-elevated)] border-b-2 border-[var(--border-main)] text-[var(--text-main)] font-mono font-extrabold uppercase tracking-wider">
                  <tr>
                    <th className="px-4 py-3">Moderator Name</th>
                    <th className="px-4 py-3">Registration No</th>
                    <th className="px-4 py-3">Assigned Subject</th>
                    <th className="px-4 py-3 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--border-main)]/30">
                  {moderators.map((m) => (
                    <tr key={m.id} className="hover:bg-[var(--bg-elevated)]">
                      <td className="px-4 py-3 font-bold text-[var(--text-main)]">{m.name}</td>
                      <td className="px-4 py-3 font-mono">{m.regNo}</td>
                      <td className="px-4 py-3 font-bold text-[#3B82F6]">{m.assignedSubject}</td>
                      <td className="px-4 py-3 text-right">
                        <button
                          type="button"
                          onClick={() => handleRemoveModerator(m.id)}
                          className="font-mono text-[#F97316] hover:underline font-extrabold cursor-pointer"
                        >
                          Revoke Role
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* CREATE SUBJECT MODAL */}
      <AnimatePresence>
        {isAddModalOpen && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => setIsAddModalOpen(false)}
              className="fixed inset-0 bg-black/70 backdrop-blur-xs"
            />
            <motion.div
              initial={{ opacity: 0, scale: 0.95, y: 10 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.96, y: 8 }}
              className="mic-window relative z-10 w-full max-w-lg rounded-2xl p-6 space-y-4"
            >
              <div className="flex items-center justify-between border-b-2 border-[var(--border-main)] pb-3">
                <h3 className="text-base font-bold text-[var(--text-main)]">
                  Add New Subject to Catalog
                </h3>
                <button
                  type="button"
                  onClick={() => setIsAddModalOpen(false)}
                  className="text-[var(--text-sub)] hover:text-[var(--text-main)] cursor-pointer"
                >
                  <CloseIcon className="w-5 h-5" />
                </button>
              </div>

              <form onSubmit={handleCreateSubject} className="space-y-3 text-xs">
                <div className="grid grid-cols-2 gap-3">
                  <div className="space-y-1">
                    <label className="font-bold text-[var(--text-main)]">Course Code</label>
                    <input
                      type="text"
                      required
                      placeholder="e.g. BCSE304L"
                      value={code}
                      onChange={(e) => setCode(e.target.value)}
                      className="w-full rounded-xl border-2 border-[var(--border-main)]/60 bg-[var(--bg-elevated)] p-2.5 font-mono uppercase text-[var(--text-main)]"
                    />
                  </div>
                  <div className="space-y-1">
                    <label className="font-bold text-[var(--text-main)]">Credits</label>
                    <input
                      type="number"
                      min={1}
                      max={6}
                      value={credits}
                      onChange={(e) => setCredits(Number(e.target.value))}
                      className="w-full rounded-xl border-2 border-[var(--border-main)]/60 bg-[var(--bg-elevated)] p-2.5 font-mono text-[var(--text-main)]"
                    />
                  </div>
                </div>

                <div className="space-y-1">
                  <label className="font-bold text-[var(--text-main)]">Course Title</label>
                  <input
                    type="text"
                    required
                    placeholder="e.g. Design and Analysis of Algorithms"
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    className="w-full rounded-xl border-2 border-[var(--border-main)]/60 bg-[var(--bg-elevated)] p-2.5 text-[var(--text-main)]"
                  />
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div className="space-y-1">
                    <label className="font-bold text-[var(--text-main)]">Semester</label>
                    <select
                      value={semester}
                      onChange={(e) => setSemester(Number(e.target.value))}
                      className="w-full rounded-xl border-2 border-[var(--border-main)]/60 bg-[var(--bg-elevated)] p-2.5 font-bold text-[var(--text-main)]"
                    >
                      {[1, 2, 3, 4, 5, 6, 7, 8].map((s) => (
                        <option key={s} value={s}>
                          Semester {s}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div className="space-y-1">
                    <label className="font-bold text-[var(--text-main)]">Department</label>
                    <input
                      type="text"
                      value={department}
                      onChange={(e) => setDepartment(e.target.value)}
                      className="w-full rounded-xl border-2 border-[var(--border-main)]/60 bg-[var(--bg-elevated)] p-2.5 text-[var(--text-main)]"
                    />
                  </div>
                </div>

                <div className="space-y-1">
                  <label className="font-bold text-[var(--text-main)]">Description</label>
                  <textarea
                    rows={2}
                    value={description}
                    onChange={(e) => setDescription(e.target.value)}
                    placeholder="Brief course objectives..."
                    className="w-full rounded-xl border-2 border-[var(--border-main)]/60 bg-[var(--bg-elevated)] p-2.5 text-[var(--text-main)]"
                  />
                </div>

                <div className="flex items-center justify-end gap-2 pt-3 border-t border-[var(--border-main)]/40">
                  <button
                    type="button"
                    onClick={() => setIsAddModalOpen(false)}
                    className="px-4 py-2 font-mono font-bold text-[var(--text-sub)] rounded-lg cursor-pointer"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    className="mic-btn-tactile px-5 py-2 bg-[#22C55E] text-[#09090B] font-mono font-extrabold rounded-lg cursor-pointer"
                  >
                    Save Subject
                  </button>
                </div>
              </form>
            </motion.div>
          </div>
        )}
      </AnimatePresence>
    </div>
  );
}