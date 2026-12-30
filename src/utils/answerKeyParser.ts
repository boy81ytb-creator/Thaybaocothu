import type { OptionKey, StatementKey } from '../types/exam';
import { normalizeOptionMarkerText } from './textNormalize';

/**
 * Parse quick Part I answer key string such as:
 * "1D 2C 3A 4B", "1.D, 2.C, 3-A", "1:D 2:C", or sequential "DCAB".
 */
export function parsePart1AnswerKey(raw: string): Record<number, OptionKey> {
  const normalized = normalizeOptionMarkerText(raw).toUpperCase().trim();
  const map: Record<number, OptionKey> = {};
  if (!normalized) return map;

  // Pattern 1: numbered pairs like "1D", "1. D", "1:D", "1-D", "Câu 1: D"
  const pairRegex = /(?:C[ÂA]U\s*)?(\d+)\s*[\.\:\-\)\s]*([ABCD])\b/g;
  let m: RegExpExecArray | null;
  while ((m = pairRegex.exec(normalized)) !== null) {
    const num = parseInt(m[1], 10);
    const key = m[2] as OptionKey;
    if (Number.isFinite(num) && num > 0) {
      map[num] = key;
    }
  }

  if (Object.keys(map).length > 0) return map;

  // Pattern 2: unnumbered sequence like "A B C D" or "ABCD"
  const lettersOnly = normalized.replace(/[^ABCD]/g, '');
  if (lettersOnly.length > 0 && lettersOnly.length === normalized.replace(/[\s,;|.-]/g, '').length) {
    for (let i = 0; i < lettersOnly.length; i += 1) {
      map[i + 1] = lettersOnly[i] as OptionKey;
    }
  }

  return map;
}

/**
 * Parse quick Part II True/False key string such as:
 * "1: ĐSĐS 2: SĐSĐ", "1. D S D S; 2. S D D S", "1: Đ-S-Đ-S"
 */
export function parsePart2AnswerKey(
  raw: string
): Record<number, Partial<Record<StatementKey, boolean>>> {
  const normalized = normalizeOptionMarkerText(raw).toUpperCase().trim();
  const map: Record<number, Partial<Record<StatementKey, boolean>>> = {};
  if (!normalized) return map;

  const keys: StatementKey[] = ['a', 'b', 'c', 'd'];

  // Split by question marker: "1:", "1.", "Câu 1:", etc.
  const entryRegex = /(?:C[ÂA]U\s*)?(\d+)\s*[\:\.\-\)]\s*([ĐDTFS\-\s\/,]+?)(?=(?:C[ÂA]U\s*)?\d+\s*[\:\.\-\)]|$|;)/g;
  let m: RegExpExecArray | null;
  while ((m = entryRegex.exec(normalized)) !== null) {
    const num = parseInt(m[1], 10);
    const seqRaw = m[2];
    if (!Number.isFinite(num) || num <= 0) continue;

    // Extract Đ/D/T (true) and S/F (false)
    const tokens = seqRaw.match(/[ĐDTFS]/g);
    if (!tokens || tokens.length === 0) continue;

    const record: Partial<Record<StatementKey, boolean>> = {};
    for (let i = 0; i < Math.min(4, tokens.length); i += 1) {
      const ch = tokens[i];
      if (ch === 'Đ' || ch === 'D' || ch === 'T') record[keys[i]] = true;
      else if (ch === 'S' || ch === 'F') record[keys[i]] = false;
    }
    if (Object.keys(record).length > 0) {
      map[num] = record;
    }
  }

  return map;
}

/**
 * Parse quick Part III short-answer key string such as:
 * "1: 12,5; 2: -3; 3: 0.75" or line-by-line "1: 12,5\n2: 15,5"
 */
export function parsePart3AnswerKey(raw: string): Record<number, string> {
  const normalized = normalizeOptionMarkerText(raw).trim();
  const map: Record<number, string> = {};
  if (!normalized) return map;

  // Prefer semicolon or newline delimited entries first so decimals with commas ("12,5") stay intact!
  const chunks = normalized
    .split(/[;\n|]+/)
    .map((c) => c.trim())
    .filter(Boolean);

  for (const chunk of chunks) {
    const m = chunk.match(/^(?:C[ÂA]U\s*)?(\d+)\s*[\:\.\-\)]\s*(.+)$/i);
    if (m) {
      const num = parseInt(m[1], 10);
      const val = m[2].trim();
      if (Number.isFinite(num) && num > 0 && val) {
        map[num] = val;
      }
    }
  }

  return map;
}
