export type ParsedByteRange =
  | { kind: 'none' }
  | { kind: 'invalid' }
  | { kind: 'range'; start: number; end: number; header: string };

export function parseByteRange(
  value: string | null,
  size: number,
): ParsedByteRange {
  if (!value) return { kind: 'none' };
  if (!Number.isSafeInteger(size) || size < 1) return { kind: 'invalid' };

  const match = /^bytes=(\d*)-(\d*)$/i.exec(value.trim());
  if (!match || (!match[1] && !match[2])) return { kind: 'invalid' };

  let start: number;
  let end: number;
  if (!match[1]) {
    const suffixLength = Number(match[2]);
    if (!Number.isSafeInteger(suffixLength) || suffixLength < 1) {
      return { kind: 'invalid' };
    }
    start = Math.max(size - suffixLength, 0);
    end = size - 1;
  } else {
    start = Number(match[1]);
    end = match[2] ? Number(match[2]) : size - 1;
    if (
      !Number.isSafeInteger(start) ||
      !Number.isSafeInteger(end) ||
      start >= size ||
      start > end
    ) {
      return { kind: 'invalid' };
    }
    end = Math.min(end, size - 1);
  }

  return {
    kind: 'range',
    start,
    end,
    header: `bytes=${start}-${end}`,
  };
}
