import * as pdfjsLib from 'pdfjs-dist';
import pdfWorkerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';
import type { TextItem } from 'pdfjs-dist/types/src/display/api';
import {
  parseExamBlocksFromList,
  type BlockItem,
  type ParseDocxOptions,
  type ParseDocxResult,
} from './docxParser';

// Bundle PDF.js worker via Vite so PDF parsing works offline and in production without CDN issues.
pdfjsLib.GlobalWorkerOptions.workerSrc = pdfWorkerUrl;

const U_START = '[[U]]';
const U_END = '[[/U]]';

// DrawOPS byte values from pdfjs-dist v6 (constructPath data buffer)
const DRAW_MOVE_TO = 0;
const DRAW_LINE_TO = 1;
const DRAW_CURVE_TO = 2;
const DRAW_QUAD_CURVE_TO = 3;
const DRAW_CLOSE_PATH = 4;

type Matrix6 = [number, number, number, number, number, number];

interface HSegment {
  x0: number;
  x1: number;
  y: number;
}

interface PdfRun {
  str: string;
  x0: number;
  x1: number;
  y: number;
  h: number;
  underlined: boolean;
}

interface PdfLine {
  baselineY: number;
  avgHeight: number;
  runs: PdfRun[];
}

function multiplyMatrix(m1: Matrix6, m2: Matrix6): Matrix6 {
  return [
    m1[0] * m2[0] + m1[2] * m2[1],
    m1[1] * m2[0] + m1[3] * m2[1],
    m1[0] * m2[2] + m1[2] * m2[3],
    m1[1] * m2[2] + m1[3] * m2[3],
    m1[0] * m2[4] + m1[2] * m2[5] + m1[4],
    m1[1] * m2[4] + m1[3] * m2[5] + m1[5],
  ];
}

function applyMatrix(m: Matrix6, x: number, y: number): [number, number] {
  return [m[0] * x + m[2] * y + m[4], m[1] * x + m[3] * y + m[5]];
}

function isNearWhiteRgb(r: number, g: number, b: number): boolean {
  // pdfjs color args can be 0..1 floats or 0..255 ints or hex strings depending on op
  const norm = r > 1 || g > 1 || b > 1 ? 255 : 1;
  return r / norm > 0.94 && g / norm > 0.94 && b / norm > 0.94;
}

function isNearWhiteColorArgs(args: unknown[]): boolean {
  if (!args || args.length === 0) return false;
  if (args.length === 1) {
    const v = args[0];
    if (typeof v === 'number') {
      const norm = v > 1 ? 255 : 1;
      return v / norm > 0.94;
    }
    if (typeof v === 'string') {
      const hex = v.replace('#', '').trim().toLowerCase();
      if (hex.length === 6) {
        const r = parseInt(hex.slice(0, 2), 16);
        const g = parseInt(hex.slice(2, 4), 16);
        const b = parseInt(hex.slice(4, 6), 16);
        if (!Number.isNaN(r) && !Number.isNaN(g) && !Number.isNaN(b)) {
          return isNearWhiteRgb(r, g, b);
        }
      }
      if (hex.length === 3) {
        return hex === 'fff' || hex === 'fef';
      }
    }
  }
  if (args.length >= 3) {
    const [r, g, b] = args;
    if (typeof r === 'number' && typeof g === 'number' && typeof b === 'number') {
      return isNearWhiteRgb(r, g, b);
    }
  }
  if (args.length === 4) {
    // CMYK: near white when all channels are ~0
    const [c, m, y, k] = args;
    if (
      typeof c === 'number' &&
      typeof m === 'number' &&
      typeof y === 'number' &&
      typeof k === 'number'
    ) {
      return c < 0.03 && m < 0.03 && y < 0.03 && k < 0.03;
    }
  }
  return false;
}

function pushRectIfUnderline(
  target: HSegment[],
  x0: number,
  y0: number,
  x1: number,
  y1: number,
  pageWidth: number
) {
  const minX = Math.min(x0, x1);
  const maxX = Math.max(x0, x1);
  const minY = Math.min(y0, y1);
  const maxY = Math.max(y0, y1);
  const width = maxX - minX;
  const height = maxY - minY;

  if (width >= 3.5 && width <= pageWidth * 0.92 && height <= 3.5) {
    target.push({ x0: minX, x1: maxX, y: (minY + maxY) / 2 });
  }
}

function pushLineIfUnderline(
  target: HSegment[],
  x0: number,
  y0: number,
  x1: number,
  y1: number,
  pageWidth: number
) {
  const minX = Math.min(x0, x1);
  const maxX = Math.max(x0, x1);
  const width = maxX - minX;
  const dy = Math.abs(y1 - y0);

  if (width >= 3.5 && width <= pageWidth * 0.92 && dy <= 1.2) {
    target.push({ x0: minX, x1: maxX, y: (y0 + y1) / 2 });
  }
}

function analyzeSubpath(
  points: Array<[number, number]>,
  paintOp: number,
  isFillWhite: boolean,
  isStrokeWhite: boolean,
  ctm: Matrix6,
  pageWidth: number,
  segments: HSegment[]
) {
  if (points.length < 2) return;
  const OPS = pdfjsLib.OPS;
  const isStroke =
    paintOp === OPS.stroke ||
    paintOp === OPS.closeStroke ||
    paintOp === OPS.fillStroke ||
    paintOp === OPS.eoFillStroke ||
    paintOp === OPS.closeFillStroke ||
    paintOp === OPS.closeEOFillStroke;
  const isFill =
    paintOp === OPS.fill ||
    paintOp === OPS.eoFill ||
    paintOp === OPS.fillStroke ||
    paintOp === OPS.eoFillStroke ||
    paintOp === OPS.closeFillStroke ||
    paintOp === OPS.closeEOFillStroke;

  const transformed = points.map(([x, y]) => applyMatrix(ctm, x, y));

  // Stroke horizontal lines
  if (isStroke && !isStrokeWhite) {
    for (let i = 0; i < transformed.length - 1; i += 1) {
      const [x0, y0] = transformed[i];
      const [x1, y1] = transformed[i + 1];
      pushLineIfUnderline(segments, x0, y0, x1, y1, pageWidth);
    }
  }

  // Filled thin horizontal rectangles (Microsoft Word / Google Docs / Chrome PDF underlines)
  if (isFill && !isFillWhite && transformed.length >= 3) {
    let minX = Infinity;
    let maxX = -Infinity;
    let minY = Infinity;
    let maxY = -Infinity;
    for (const [x, y] of transformed) {
      if (x < minX) minX = x;
      if (x > maxX) maxX = x;
      if (y < minY) minY = y;
      if (y > maxY) maxY = y;
    }
    pushRectIfUnderline(segments, minX, minY, maxX, maxY, pageWidth);
  }
}

function extractDrawBufferSegments(
  data: Float32Array | number[],
  paintOp: number,
  isFillWhite: boolean,
  isStrokeWhite: boolean,
  ctm: Matrix6,
  pageWidth: number,
  segments: HSegment[]
) {
  let subpath: Array<[number, number]> = [];
  const flush = () => {
    if (subpath.length >= 2) {
      analyzeSubpath(subpath, paintOp, isFillWhite, isStrokeWhite, ctm, pageWidth, segments);
    }
    subpath = [];
  };

  for (let i = 0; i < data.length; ) {
    const drawOp = data[i++];
    if (drawOp === DRAW_MOVE_TO) {
      flush();
      const x = data[i++];
      const y = data[i++];
      if (Number.isFinite(x) && Number.isFinite(y)) {
        subpath.push([x, y]);
      }
    } else if (drawOp === DRAW_LINE_TO) {
      const x = data[i++];
      const y = data[i++];
      if (Number.isFinite(x) && Number.isFinite(y)) {
        subpath.push([x, y]);
      }
    } else if (drawOp === DRAW_CURVE_TO) {
      // Skip bezier curves — not straight underline rules
      i += 6;
    } else if (drawOp === DRAW_QUAD_CURVE_TO) {
      i += 4;
    } else if (drawOp === DRAW_CLOSE_PATH) {
      if (subpath.length >= 2) {
        subpath.push(subpath[0]);
      }
      flush();
    } else {
      break;
    }
  }
  flush();
}

/**
 * Inspect PDF page graphics operator list to collect horizontal underline segments
 * drawn as thin filled rectangles or horizontal stroked lines.
 */
async function extractUnderlineSegments(
  page: pdfjsLib.PDFPageProxy,
  pageWidth: number
): Promise<HSegment[]> {
  const segments: HSegment[] = [];
  const opList = await page.getOperatorList();
  const OPS = pdfjsLib.OPS;

  let ctm: Matrix6 = [1, 0, 0, 1, 0, 0];
  let fillWhite = false;
  let strokeWhite = false;
  const stateStack: Array<{ ctm: Matrix6; fillWhite: boolean; strokeWhite: boolean }> = [];

  // Fallback tracking for non-constructPath legacy operators
  let pendingPoints: Array<[number, number]> = [];
  let pendingRects: Array<[number, number, number, number]> = [];

  const flushPending = (paintOp: number) => {
    if (pendingPoints.length >= 2) {
      analyzeSubpath(pendingPoints, paintOp, fillWhite, strokeWhite, ctm, pageWidth, segments);
    }
    const isStroke =
      paintOp === OPS.stroke ||
      paintOp === OPS.closeStroke ||
      paintOp === OPS.fillStroke ||
      paintOp === OPS.eoFillStroke ||
      paintOp === OPS.closeFillStroke ||
      paintOp === OPS.closeEOFillStroke;
    const isFill =
      paintOp === OPS.fill ||
      paintOp === OPS.eoFill ||
      paintOp === OPS.fillStroke ||
      paintOp === OPS.eoFillStroke ||
      paintOp === OPS.closeFillStroke ||
      paintOp === OPS.closeEOFillStroke;

    for (const [rx, ry, rw, rh] of pendingRects) {
      const [x0, y0] = applyMatrix(ctm, rx, ry);
      const [x1, y1] = applyMatrix(ctm, rx + rw, ry + rh);
      if (isFill && !fillWhite) {
        pushRectIfUnderline(segments, x0, y0, x1, y1, pageWidth);
      } else if (isStroke && !strokeWhite) {
        pushRectIfUnderline(segments, x0, y0, x1, y1, pageWidth);
      }
    }
    pendingPoints = [];
    pendingRects = [];
  };

  for (let i = 0; i < opList.fnArray.length; i += 1) {
    const fn = opList.fnArray[i];
    const args = opList.argsArray[i] as unknown[];

    switch (fn) {
      case OPS.save:
        stateStack.push({ ctm: [...ctm] as Matrix6, fillWhite, strokeWhite });
        break;
      case OPS.restore: {
        const prev = stateStack.pop();
        if (prev) {
          ctm = prev.ctm;
          fillWhite = prev.fillWhite;
          strokeWhite = prev.strokeWhite;
        }
        break;
      }
      case OPS.transform:
        if (Array.isArray(args) && args.length >= 6) {
          const next = args.slice(0, 6) as Matrix6;
          ctm = multiplyMatrix(ctm, next);
        }
        break;

      case OPS.setFillGray:
      case OPS.setFillRGBColor:
      case OPS.setFillCMYKColor:
      case OPS.setFillColor:
      case OPS.setFillColorN:
        fillWhite = isNearWhiteColorArgs(args);
        break;

      case OPS.setStrokeGray:
      case OPS.setStrokeRGBColor:
      case OPS.setStrokeCMYKColor:
      case OPS.setStrokeColor:
      case OPS.setStrokeColorN:
        strokeWhite = isNearWhiteColorArgs(args);
        break;

      case OPS.constructPath: {
        if (!Array.isArray(args) || args.length < 2) break;
        const paintOp = args[0];
        const pathData = args[1];

        // pdfjs-dist v6 format: [paintOp, [Float32Array], minMax]
        if (typeof paintOp === 'number' && paintOp !== OPS.endPath) {
          if (Array.isArray(pathData) && pathData[0] && 'length' in pathData[0]) {
            extractDrawBufferSegments(
              pathData[0] as Float32Array | number[],
              paintOp,
              fillWhite,
              strokeWhite,
              ctm,
              pageWidth,
              segments
            );
          } else if (pathData instanceof Float32Array) {
            extractDrawBufferSegments(
              pathData,
              paintOp,
              fillWhite,
              strokeWhite,
              ctm,
              pageWidth,
              segments
            );
          }
        } else if (Array.isArray(paintOp) && Array.isArray(pathData)) {
          // pdfjs-dist v3/v4 compatibility: [opsArray, coordsArray, minMax]
          let cIdx = 0;
          const pts: Array<[number, number]> = [];
          for (const subOp of paintOp) {
            if (subOp === OPS.moveTo) {
              pts.push([pathData[cIdx++] as number, pathData[cIdx++] as number]);
            } else if (subOp === OPS.lineTo) {
              pts.push([pathData[cIdx++] as number, pathData[cIdx++] as number]);
            } else if (subOp === OPS.curveTo) {
              cIdx += 6;
            } else if (subOp === OPS.curveTo2 || subOp === OPS.curveTo3) {
              cIdx += 4;
            } else if (subOp === OPS.rectangle) {
              const rx = pathData[cIdx++] as number;
              const ry = pathData[cIdx++] as number;
              const rw = pathData[cIdx++] as number;
              const rh = pathData[cIdx++] as number;
              const [x0, y0] = applyMatrix(ctm, rx, ry);
              const [x1, y1] = applyMatrix(ctm, rx + rw, ry + rh);
              if (!fillWhite || !strokeWhite) {
                pushRectIfUnderline(segments, x0, y0, x1, y1, pageWidth);
              }
            }
          }
          if (pts.length >= 2) {
            analyzeSubpath(pts, OPS.stroke, fillWhite, strokeWhite, ctm, pageWidth, segments);
          }
        }
        break;
      }

      case OPS.moveTo:
        if (Array.isArray(args) && args.length >= 2) {
          pendingPoints.push([args[0] as number, args[1] as number]);
        }
        break;
      case OPS.lineTo:
        if (Array.isArray(args) && args.length >= 2) {
          pendingPoints.push([args[0] as number, args[1] as number]);
        }
        break;
      case OPS.rectangle:
        if (Array.isArray(args) && args.length >= 4) {
          pendingRects.push([
            args[0] as number,
            args[1] as number,
            args[2] as number,
            args[3] as number,
          ]);
        }
        break;
      case OPS.stroke:
      case OPS.closeStroke:
      case OPS.fill:
      case OPS.eoFill:
      case OPS.fillStroke:
      case OPS.eoFillStroke:
      case OPS.closeFillStroke:
      case OPS.closeEOFillStroke:
        flushPending(fn);
        break;
      case OPS.endPath:
        pendingPoints = [];
        pendingRects = [];
        break;
      default:
        break;
    }
  }

  return segments;
}

function isRunUnderlinedBySegments(run: Omit<PdfRun, 'underlined'>, segments: HSegment[]): boolean {
  const textLen = run.str.trim().length;
  if (textLen === 0) return false;

  const width = Math.max(0.5, run.x1 - run.x0);
  const h = Math.max(6, run.h);
  const minLineY = run.y - h * 0.55;
  const maxLineY = run.y + h * 0.16;

  let coveredWidth = 0;
  for (const seg of segments) {
    if (seg.y < minLineY || seg.y > maxLineY) continue;
    const overlapLeft = Math.max(run.x0, seg.x0);
    const overlapRight = Math.min(run.x1, seg.x1);
    const overlap = overlapRight - overlapLeft;
    if (overlap > 0) {
      coveredWidth += overlap;
      // Fast exit if a single underline clearly spans the run (or letter prefix like "A.")
      if (overlap >= Math.min(width * 0.4, 8)) {
        return true;
      }
    }
  }

  return coveredWidth >= Math.min(width * 0.4, 8);
}

/**
 * Check if a PDF text run contains partial underline (e.g. a single long PDF text run
 * "A. 1   B. 2   C. 3   D. 4" where only "B. 2" is underlined!).
 * Splits the run proportionally by character index so [[U]] wraps ONLY the underlined portion.
 */
function splitRunByUnderlineSegments(
  run: Omit<PdfRun, 'underlined'>,
  segments: HSegment[]
): PdfRun[] {
  const str = run.str;
  if (!str.trim()) {
    return [{ ...run, underlined: false }];
  }

  const width = run.x1 - run.x0;
  const h = Math.max(6, run.h);
  const minLineY = run.y - h * 0.55;
  const maxLineY = run.y + h * 0.16;

  // Collect matching underline segments overlapping this run
  const matching = segments.filter((seg) => {
    if (seg.y < minLineY || seg.y > maxLineY) return false;
    return Math.min(run.x1, seg.x1) - Math.max(run.x0, seg.x0) >= 2.5;
  });

  if (matching.length === 0) {
    return [{ ...run, underlined: false }];
  }

  // If the entire run is short or fully covered, return as a single underlined run
  if (str.length <= 2 || width <= 0.5) {
    return [{ ...run, underlined: isRunUnderlinedBySegments(run, matching) }];
  }

  const charCount = str.length;
  const charW = width / charCount;
  const flags: boolean[] = new Array(charCount).fill(false);

  for (let i = 0; i < charCount; i += 1) {
    const ch = str[i];
    if (/\s/.test(ch)) continue;
    const cx0 = run.x0 + i * charW;
    const cx1 = cx0 + charW;
    const cMid = (cx0 + cx1) / 2;
    for (const seg of matching) {
      if (cMid >= seg.x0 - 0.8 && cMid <= seg.x1 + 0.8) {
        flags[i] = true;
        break;
      }
    }
  }

  // If no non-space character is underlined, return false
  if (!flags.some(Boolean)) {
    return [{ ...run, underlined: false }];
  }

  // If all non-space characters are underlined, keep intact
  const nonSpaceChars = str.split('').map((c, idx) => ({ c, u: flags[idx] })).filter((x) => !/\s/.test(x.c));
  if (nonSpaceChars.every((x) => x.u)) {
    return [{ ...run, underlined: true }];
  }

  // Otherwise split into contiguous underlined / non-underlined sub-runs
  const out: PdfRun[] = [];
  let start = 0;
  let curU = flags[0];
  for (let i = 1; i <= charCount; i += 1) {
    const isEnd = i === charCount;
    const nextU = isEnd ? !curU : flags[i];
    // Treat whitespace between two underlined chars as continuing the same underline state
    if (!isEnd && /\s/.test(str[i])) {
      continue;
    }
    if (isEnd || nextU !== curU) {
      const piece = str.slice(start, i);
      if (piece) {
        out.push({
          str: piece,
          x0: run.x0 + start * charW,
          x1: run.x0 + i * charW,
          y: run.y,
          h: run.h,
          underlined: curU,
        });
      }
      start = i;
      curU = nextU;
    }
  }

  return out;
}

function formatLineMarked(line: PdfLine): string {
  const sorted = [...line.runs].sort((a, b) => a.x0 - b.x0);
  if (sorted.length === 0) return '';

  // Estimate typical character width for smart spacing / tab detection
  let totalChars = 0;
  let totalWidth = 0;
  for (const r of sorted) {
    const len = r.str.trim().length;
    if (len > 0 && r.x1 > r.x0) {
      totalChars += len;
      totalWidth += r.x1 - r.x0;
    }
  }
  const avgCharW = totalChars > 0 ? Math.max(3, totalWidth / totalChars) : Math.max(4, line.avgHeight * 0.48);

  const tokens: Array<{ text: string; underlined: boolean; isBreak?: boolean }> = [];

  for (let i = 0; i < sorted.length; i += 1) {
    const cur = sorted[i];
    const prev = i > 0 ? sorted[i - 1] : null;

    if (prev) {
      const gap = cur.x0 - prev.x1;
      if (gap >= Math.max(14, avgCharW * 2.8)) {
        tokens.push({ text: '\t', underlined: false, isBreak: true });
      } else if (gap >= Math.max(1.2, avgCharW * 0.2)) {
        const prevEndsSpace = /\s$/.test(prev.str);
        const curStartsSpace = /^\s/.test(cur.str);
        if (!prevEndsSpace && !curStartsSpace) {
          tokens.push({
            text: ' ',
            underlined: prev.underlined && cur.underlined,
          });
        }
      }
    }

    if (cur.str) {
      tokens.push({
        text: cur.str,
        underlined: cur.underlined,
      });
    }
  }

  // Emit [[U]]...[[/U]] cleanly, never bleeding across \t
  let out = '';
  let inU = false;
  const closeU = () => {
    if (inU) {
      out += U_END;
      inU = false;
    }
  };

  for (const tok of tokens) {
    if (tok.isBreak) {
      closeU();
      out += tok.text;
      continue;
    }

    const isSpaceOnly = tok.text.trim().length === 0;
    if (isSpaceOnly) {
      if (!tok.underlined) closeU();
      out += tok.text;
      continue;
    }

    if (tok.underlined) {
      if (!inU) {
        out += U_START;
        inU = true;
      }
      out += tok.text;
    } else {
      closeU();
      out += tok.text;
    }
  }

  closeU();
  return out.replace(/\u00A0/g, ' ');
}

function isIgnorablePageFooter(plain: string): boolean {
  const trimmed = plain.trim();
  if (!trimmed) return true;
  if (/^Trang\s+\d+\s*(?:\/\s*\d+)?$/i.test(trimmed)) return true;
  if (/^Page\s+\d+\s*(?:of\s*\d+)?$/i.test(trimmed)) return true;
  if (/^-\s*\d+\s*-$/.test(trimmed)) return true;
  return false;
}

export async function parsePdfFile(
  file: File,
  options: ParseDocxOptions
): Promise<ParseDocxResult> {
  const buffer = await file.arrayBuffer();
  const loadingTask = pdfjsLib.getDocument({
    data: new Uint8Array(buffer),
  });

  let pdf: pdfjsLib.PDFDocumentProxy;
  try {
    pdf = await loadingTask.promise;
  } catch {
    throw new Error(
      'Không thể mở file PDF này. Vui lòng kiểm tra file không bị hỏng hoặc đặt mật khẩu.'
    );
  }

  const allBlocks: BlockItem[] = [];
  let totalTextLength = 0;

  try {
    for (let pageNum = 1; pageNum <= pdf.numPages; pageNum += 1) {
      const page = await pdf.getPage(pageNum);
      const viewport = page.getViewport({ scale: 1 });
      const pageWidth = viewport.width || 595;

      const [textContent, underlineSegments] = await Promise.all([
        page.getTextContent(),
        extractUnderlineSegments(page, pageWidth).catch(() => [] as HSegment[]),
      ]);

      const rawRuns: PdfRun[] = [];
      for (const item of textContent.items) {
        if (!('str' in item)) continue;
        const t = item as TextItem;
        if (!t.str) continue;

        const transform = t.transform || [1, 0, 0, 1, 0, 0];
        const x0 = transform[4];
        const y = transform[5];
        const fontHeight =
          Math.abs(t.height || 0) ||
          Math.hypot(transform[0], transform[1]) ||
          Math.hypot(transform[2], transform[3]) ||
          11;
        const width = Math.max(0, t.width || 0);
        const x1 = x0 + width;

        if (t.str.trim().length > 0) {
          totalTextLength += t.str.trim().length;
        }

        const splitRuns = splitRunByUnderlineSegments(
          { str: t.str, x0, x1, y, h: fontHeight },
          underlineSegments
        );
        rawRuns.push(...splitRuns);
      }

      // Sort top-to-bottom (descending PDF y), then left-to-right
      rawRuns.sort((a, b) => {
        const dy = b.y - a.y;
        if (Math.abs(dy) > 2) return dy;
        return a.x0 - b.x0;
      });

      // Group runs into visual lines, gently attaching small superscripts/subscripts
      const lines: PdfLine[] = [];
      for (const run of rawRuns) {
        if (!run.str.trim() && run.x1 - run.x0 < 2) continue;

        let targetLine: PdfLine | null = null;
        let bestDy = Infinity;

        for (const line of lines) {
          const dy = Math.abs(run.y - line.baselineY);
          const sameLineTol = Math.max(3.2, line.avgHeight * 0.45);
          if (dy <= sameLineTol && dy < bestDy) {
            bestDy = dy;
            targetLine = line;
          }
        }

        // Superscript / subscript attachment fallback
        if (!targetLine) {
          for (const line of lines) {
            const dy = Math.abs(run.y - line.baselineY);
            const isSmallScript = run.h <= line.avgHeight * 0.78;
            if (isSmallScript && dy <= line.avgHeight * 0.68) {
              const closeHoriz = line.runs.some(
                (r) => Math.abs(run.x0 - r.x1) <= 8 || Math.abs(r.x0 - run.x1) <= 8
              );
              if (closeHoriz && dy < bestDy) {
                bestDy = dy;
                targetLine = line;
              }
            }
          }
        }

        if (targetLine) {
          targetLine.runs.push(run);
          if (run.h >= targetLine.avgHeight * 0.85) {
            const n = targetLine.runs.length;
            targetLine.baselineY = (targetLine.baselineY * (n - 1) + run.y) / n;
            targetLine.avgHeight = (targetLine.avgHeight * (n - 1) + run.h) / n;
          }
        } else {
          lines.push({
            baselineY: run.y,
            avgHeight: run.h,
            runs: [run],
          });
        }
      }

      // Sort lines top-to-bottom after clustering
      lines.sort((a, b) => b.baselineY - a.baselineY);

      for (const line of lines) {
        const marked = formatLineMarked(line);
        const plain = marked.replace(/\[\[U\]\]|\[\[\/U\]\]/g, '');
        if (!isIgnorablePageFooter(plain)) {
          allBlocks.push({
            type: 'line',
            marked,
            plain,
          });
        }
      }
    }
  } finally {
    await loadingTask.destroy();
  }

  if (totalTextLength < 25) {
    throw new Error(
      'File PDF này không có văn bản có thể đọc được (có thể là file PDF scan/ảnh chụp). Vui lòng tải lên file Word (.docx) gốc hoặc PDF xuất trực tiếp từ Word/Google Docs.'
    );
  }

  const defaultName = file.name.replace(/\.pdf$/i, '').trim() || 'Đề thi mới';
  return parseExamBlocksFromList(defaultName, allBlocks, options, 0);
}
