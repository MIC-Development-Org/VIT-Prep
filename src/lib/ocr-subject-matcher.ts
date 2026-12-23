import type { Subject } from '@/types';

export interface SubjectMatchResult {
  subject: Subject;
  matchedBy: 'code' | 'name' | 'tokens' | 'filename';
  confidence: 'high' | 'medium';
}

const STOP_WORDS = new Set([
  'and',
  'for',
  'the',
  'with',
  'from',
  'into',
  'using',
  'based',
  'lab',
  'theory',
  'introduction',
  'principles',
  'fundamentals',
  'applications',
]);

function normalizeText(value: string): string {
  return value
    .toUpperCase()
    .replace(/[^A-Z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function normalizeCompact(value: string): string {
  return value.toUpperCase().replace(/[^A-Z0-9]/g, '');
}

/**
 * Fixes common OCR digit/letter confusions inside course-code-like tokens
 * (e.g. "BCSE3O1L" -> "BCSE301L", "BECE2O4l" -> "BECE2041" / "BECE204L").
 */
function normalizeOcrCourseCode(token: string): string {
  const match =
    /^([A-Z015]{3,4}?)([0-9OILSB]{3})([A-Z01])$/.exec(token) ??
    /^([A-Z015]{3,4}?)([0-9OILSB]{3,4})()$/.exec(token);
  if (!match) return token;
  const [, prefixRaw, digitsRaw, suffixRaw] = match;
  const prefix = prefixRaw
    .replace(/0/g, 'O')
    .replace(/1/g, 'I')
    .replace(/5/g, 'S');
  const digits = digitsRaw
    .replace(/O/g, '0')
    .replace(/[IL]/g, '1')
    .replace(/S/g, '5')
    .replace(/B/g, '8');
  const suffix = suffixRaw === '1' ? 'L' : suffixRaw === '0' ? 'P' : suffixRaw;
  return `${prefix}${digits}${suffix}`;
}

function tokenizeWords(value: string): string[] {
  return normalizeText(value)
    .split(' ')
    .filter((word) => word.length >= 3 && !STOP_WORDS.has(word));
}

function matchByCode(
  sourceText: string,
  subjects: readonly Subject[],
): Subject | null {
  const normalized = normalizeText(sourceText);
  const compact = normalizeCompact(sourceText);
  if (!compact) return null;

  // 1. Exact course code with word boundaries or compact match (handles spaces like "BCSE 301L")
  for (const subject of subjects) {
    const code = subject.code.toUpperCase();
    const wordPattern = new RegExp(`\\b${code}\\b`);
    if (wordPattern.test(normalized) || compact.includes(code)) {
      return subject;
    }
  }

  // 2. OCR-tolerant course code match on candidate tokens
  const ocrTokens = normalized
    .replace(/([A-Z]{3,5})\s+([0-9OILSB]{3,4}[A-Z0-9]?)/g, '$1$2')
    .split(' ')
    .map(normalizeOcrCourseCode);
  const ocrSet = new Set(ocrTokens);

  for (const subject of subjects) {
    if (ocrSet.has(subject.code.toUpperCase())) {
      return subject;
    }
  }

  return null;
}

function matchByNameOrTokens(
  sourceText: string,
  subjects: readonly Subject[],
): { subject: Subject; matchedBy: 'name' | 'tokens'; confidence: 'high' | 'medium' } | null {
  const normalized = normalizeText(sourceText);
  if (!normalized) return null;

  // 1. Exact subject name substring match
  for (const subject of subjects) {
    const subjectName = normalizeText(subject.name);
    if (subjectName.length >= 6 && normalized.includes(subjectName)) {
      return { subject, matchedBy: 'name', confidence: 'high' };
    }
  }

  // 2. Meaningful token overlap
  const textTokens = new Set(tokenizeWords(sourceText));
  if (textTokens.size === 0) return null;

  let bestSubject: Subject | null = null;
  let bestScore = 0;
  let tied = false;

  for (const subject of subjects) {
    const subjectTokens = tokenizeWords(subject.name);
    if (subjectTokens.length === 0) continue;
    const hits = subjectTokens.filter((token) => textTokens.has(token)).length;
    const minRequired = subjectTokens.length === 1 ? 1 : 2;
    const ratio = hits / subjectTokens.length;

    if (hits >= minRequired && ratio >= 0.6) {
      const score = ratio * 100 + hits;
      if (score > bestScore) {
        bestScore = score;
        bestSubject = subject;
        tied = false;
      } else if (score === bestScore) {
        tied = true;
      }
    }
  }

  if (bestSubject && !tied) {
    return { subject: bestSubject, matchedBy: 'tokens', confidence: 'medium' };
  }

  return null;
}

/**
 * Matches extracted OCR/PDF text (and filename as a fallback) against the
 * available course catalog. Returns null if no confident match is found.
 */
export function matchSubjectFromText(
  extractedText: string,
  filename: string,
  subjects: readonly Subject[],
): SubjectMatchResult | null {
  if (subjects.length === 0) return null;

  const codeMatch = matchByCode(extractedText, subjects);
  if (codeMatch) {
    return { subject: codeMatch, matchedBy: 'code', confidence: 'high' };
  }

  const nameMatch = matchByNameOrTokens(extractedText, subjects);
  if (nameMatch) {
    return nameMatch;
  }

  if (filename.trim()) {
    const filenameCodeMatch = matchByCode(filename, subjects);
    if (filenameCodeMatch) {
      return {
        subject: filenameCodeMatch,
        matchedBy: 'filename',
        confidence: 'medium',
      };
    }
    const filenameNameMatch = matchByNameOrTokens(filename, subjects);
    if (filenameNameMatch) {
      return {
        subject: filenameNameMatch.subject,
        matchedBy: 'filename',
        confidence: 'medium',
      };
    }
  }

  return null;
}
