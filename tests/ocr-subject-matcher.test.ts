import assert from 'node:assert/strict';
import test from 'node:test';
import { matchSubjectFromText } from '../src/lib/ocr-subject-matcher';
import type { Subject } from '../src/types';

const SAMPLE_SUBJECTS: Subject[] = [
  {
    id: 'subj-1',
    code: 'BCSE301L',
    name: 'Software Engineering',
    semester: 5,
    department: 'CSE',
    credits: 3,
    description: 'Software Engineering concepts',
    modules: [],
  },
  {
    id: 'subj-2',
    code: 'BCSE302L',
    name: 'Database Systems',
    semester: 5,
    department: 'CSE',
    credits: 4,
    description: 'Relational databases and SQL',
    modules: [],
  },
  {
    id: 'subj-3',
    code: 'BECE204L',
    name: 'Microprocessors and Microcontrollers',
    semester: 4,
    department: 'ECE',
    credits: 3,
    description: '8086 and ARM architecture',
    modules: [],
  },
];

test('matches exact course code from extracted text', () => {
  const result = matchSubjectFromText(
    'VIT Vellore CAT-1 Question Paper\nCourse: BCSE302L\nSlot: A1',
    'scan_001.pdf',
    SAMPLE_SUBJECTS,
  );

  assert.equal(result?.subject.id, 'subj-2');
  assert.equal(result?.matchedBy, 'code');
  assert.equal(result?.confidence, 'high');
});

test('matches OCR-noisy course code with digit/letter confusions', () => {
  const result = matchSubjectFromText(
    'Course Code: BCSE3O1L\nMid Term Notes',
    'notes.png',
    SAMPLE_SUBJECTS,
  );

  assert.equal(result?.subject.id, 'subj-1');
  assert.equal(result?.matchedBy, 'code');
});

test('matches exact subject name from extracted text', () => {
  const result = matchSubjectFromText(
    'Lecture Notes on Microprocessors and Microcontrollers - Module 2',
    'lecture2.pdf',
    SAMPLE_SUBJECTS,
  );

  assert.equal(result?.subject.id, 'subj-3');
  assert.equal(result?.matchedBy, 'name');
  assert.equal(result?.confidence, 'high');
});

test('matches by filename when extracted text is empty or unrelated', () => {
  const result = matchSubjectFromText(
    '',
    'BCSE301L_Module4_Testing.pptx',
    SAMPLE_SUBJECTS,
  );

  assert.equal(result?.subject.id, 'subj-1');
  assert.equal(result?.matchedBy, 'filename');
});

test('returns null when neither text nor filename matches any subject', () => {
  const result = matchSubjectFromText(
    'Random handwritten doodle without course info',
    'IMG_20261212.jpg',
    SAMPLE_SUBJECTS,
  );

  assert.equal(result, null);
});
