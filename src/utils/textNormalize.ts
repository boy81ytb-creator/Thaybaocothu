import type { OptionKey, StatementKey } from '../types/exam';

/**
 * Normalize lookalike Greek / Cyrillic / smart-dash characters commonly produced
 * by Vietnamese PDF/Word fonts before splitting options or answers.
 */
export function normalizeLookalikeChars(input: string): string {
  if (!input) return '';
  return input
    // Greek & Cyrillic uppercase homoglyphs for A, B, C, D, E, H, K, M, O, P, T, X
    .replace(/[\u0391\u0410\uFF21]/g, 'A') // Α, А, Ａ -> A
    .replace(/[\u0392\u0412\uFF22]/g, 'B') // Β, В, Ｂ -> B
    .replace(/[\u0421\u03F9\uFF23]/g, 'C') // С, Ϲ, Ｃ -> C
    .replace(/[\uFF24]/g, 'D') // Ｄ -> D
    .replace(/[\u0395\u0415\uFF25]/g, 'E') // Ε, Е, Ｅ -> E
    .replace(/[\u039D]/g, 'N') // Ν -> N
    .replace(/[\u039F\u041E]/g, 'O') // Ο, О -> O
    .replace(/[\u03A1\u0420]/g, 'P') // Ρ, Р -> P
    .replace(/[\u03A4\u0422]/g, 'T') // Τ, Т -> T
    .replace(/[\u03A7\u0425]/g, 'X') // Χ, Х -> X
    // Lowercase lookalikes used in Part II statements a), b), c), d)
    .replace(/[\u0430\u03B1\uFF41]/g, (m) => (m === '\u03B1' ? m : 'a')) // preserve Greek α in math
    .replace(/[\u0441\uFF43]/g, 'c')
    .replace(/[\uFF42]/g, 'b')
    .replace(/[\uFF44]/g, 'd')
    // Dashes & minus signs
    .replace(/[\u2013\u2014\u2212\u2010\u2011]/g, '-')
    // Fullwidth punctuation sometimes emitted by converters
    .replace(/\uFF0E/g, '.')
    .replace(/\uFF09/g, ')')
    .replace(/\u00A0/g, ' ');
}

/**
 * Normalize ONLY option-marker-like Greek/Cyrillic lookalikes right before option letters
 * (safer inside math expressions where α/β should remain Greek!).
 */
export function normalizeOptionMarkerText(input: string): string {
  if (!input) return '';
  return input
    .replace(/[\u0391\u0410\uFF21]/g, 'A')
    .replace(/[\u0392\u0412\uFF22]/g, 'B')
    .replace(/[\u0421\u03F9\uFF23]/g, 'C')
    .replace(/[\uFF24]/g, 'D')
    .replace(/[\u2013\u2014\u2212]/g, '-')
    .replace(/\uFF0E/g, '.')
    .replace(/\uFF09/g, ')')
    .replace(/\u00A0/g, ' ');
}

const FIGURE_KEYWORDS_RE =
  /(hình\s*vẽ\s*(?:bên|dưới|sau|minh\s*họa)|đồ\s*thị|bảng\s*biến\s*thiên|bảng\s*xét\s*dấu|tham\s*khảo\s*hình|biểu\s*đồ|như\s*hình\s*(?:vẽ|bên|dưới|\d)|xem\s*hình|quan\s*sát\s*hình)/i;

export function mentionsFigureKeyword(text: string): boolean {
  if (!text) return false;
  return FIGURE_KEYWORDS_RE.test(text);
}

/**
 * Normalize an array of Part I options: ensures unique id & key A..D order.
 */
export function extractInlineImagesFromHtml(
  html: string,
  existingImages?: string[]
): { cleanHtml: string; images: string[] } {
  const images: string[] = [...(existingImages || [])];
  const imgRegex = /<img\b[^>]*\bsrc=["']([^"']+)["'][^>]*>/gi;
  let cleanHtml = html;
  let m: RegExpExecArray | null;
  while ((m = imgRegex.exec(html)) !== null) {
    const src = m[1].trim();
    if (src && !images.includes(src)) {
      images.push(src);
    }
  }
  cleanHtml = cleanHtml
    .replace(imgRegex, '')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
  return { cleanHtml, images };
}

export function normalizeOptionKey(raw: string): OptionKey | '' {
  const norm = normalizeOptionMarkerText(raw).trim().toUpperCase();
  if (norm === 'A' || norm === 'B' || norm === 'C' || norm === 'D') {
    return norm;
  }
  return '';
}

export function normalizeStatementKey(raw: string): StatementKey | '' {
  const norm = normalizeOptionMarkerText(raw).trim().toLowerCase();
  if (norm === 'a' || norm === 'b' || norm === 'c' || norm === 'd') {
    return norm;
  }
  return '';
}
