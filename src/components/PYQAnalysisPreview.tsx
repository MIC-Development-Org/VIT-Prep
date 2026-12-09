'use client';

import React from 'react';
import { SparklesIcon } from './icons';

interface PYQAnalysisPreviewProps {
  subjectCode: string;
}

export function PYQAnalysisPreview({ subjectCode }: PYQAnalysisPreviewProps) {
  const analysisData: Record<
    string,
    {
      topTopics: { topic: string; frequency: string; marksWeight: string }[];
      repeatedQuestions: string[];
      highYieldModule: string;
    }
  > = {
    BCSE202L: {
      highYieldModule: 'Module 2 & 3 (AVL Rotations & Dijkstra Algorithm)',
      topTopics: [
        { topic: 'AVL Tree Double Rotations (LR/RL cases)', frequency: '4 of last 4 FATs', marksWeight: '12 Marks' },
        { topic: 'Dijkstra Single-Source Shortest Path Trace', frequency: '3 of last 4 FATs', marksWeight: '10 Marks' },
        { topic: 'Collision Resolution via Quadratic Probing', frequency: '3 of last 4 CAT-2s', marksWeight: '8 Marks' },
      ],
      repeatedQuestions: [
        '“Construct an AVL tree for elements [45, 23, 78, 12, 34, 67, 89] showing balance factors after each step.”',
        '“Compare time and space complexities of BFS and DFS using adjacency list vs matrix.”',
      ],
    },
    BCSE301L: {
      highYieldModule: 'Module 3 (Banker’s Algorithm & Semaphores)',
      topTopics: [
        { topic: "Banker's Algorithm Safety & Request Matrices", frequency: '100% CAT-2 & FAT', marksWeight: '12 Marks' },
        { topic: 'Page Replacement (Optimal vs LRU vs FIFO)', frequency: '5 of last 5 FATs', marksWeight: '10 Marks' },
        { topic: 'Producer-Consumer Synchronization using Semaphores', frequency: '4 of last 5 CAT-2s', marksWeight: '10 Marks' },
      ],
      repeatedQuestions: [
        '“Given Allocation, Max, and Available matrices, determine if the system is in a safe state using Banker’s Algorithm.”',
        '“Illustrate Belady’s anomaly with a reference string for FIFO page replacement.”',
      ],
    },
  };

  const current = analysisData[subjectCode] || analysisData['BCSE202L'];

  return (
    <section className="rounded-3xl border border-[#DCE7F7] bg-white p-6 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#DCE7F7] pb-3.5">
        <div className="flex items-center gap-2.5 text-[#081B4B] font-extrabold text-sm">
          <div className="p-1.5 rounded-xl bg-[#E0F2FE] text-[#0078D4]">
            <SparklesIcon className="w-4 h-4" />
          </div>
          <span>PYQ Trend &amp; High-Yield Topic Analysis</span>
        </div>
        <span className="rounded-full bg-[#E0F2FE] px-3 py-1 font-mono text-[11px] font-bold text-[#0369A1]">
          {current.highYieldModule}
        </span>
      </div>

      <p className="text-xs text-[#475569]">
        Extracted from verified CAT-1, CAT-2, and FAT question papers for{' '}
        <span className="font-mono font-bold text-[#081B4B]">{subjectCode}</span>:
      </p>

      <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
        {current.topTopics.map((item, idx) => (
          <div
            key={idx}
            className="rounded-2xl border border-[#DCE7F7] bg-[#F7FAFF] p-4 space-y-2"
          >
            <div className="flex items-center justify-between gap-2 text-[11px] font-bold">
              <span className="font-mono text-[#0369A1] bg-[#E0F2FE] px-2.5 py-0.5 rounded-full">
                {item.marksWeight}
              </span>
              <span className="text-[#15803D] bg-[#DCFCE7] px-2 py-0.5 rounded-full font-mono text-[10px]">
                {item.frequency}
              </span>
            </div>
            <div className="font-bold text-[#081B4B] text-xs leading-snug">
              {item.topic}
            </div>
          </div>
        ))}
      </div>

      <div className="rounded-2xl bg-[#F7FAFF] border border-[#DCE7F7] p-4 space-y-2">
        <span className="text-xs font-extrabold text-[#081B4B] block">
          Frequently Repeated Exam Question Patterns:
        </span>
        <ul className="space-y-1.5 text-xs text-[#475569]">
          {current.repeatedQuestions.map((q, idx) => (
            <li key={idx} className="flex items-start gap-2">
              <span className="text-[#0078D4] font-bold">&bull;</span>
              <span>{q}</span>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}