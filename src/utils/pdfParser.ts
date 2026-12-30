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

interface VSegment {
  x: number;
  y0: number;
  y1: number;
}

interface RectBox {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}

interface GraphicBox extends RectBox {
  kind: 'image' | 'vector' | 'curve' | 'diag';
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

interface PageGeometry {
  underlines: HSegment[];
  hLines: HSegment[];
  vLines: VSegment[];
  graphics: GraphicBox[];
}

interface PositionedBlock {
  topY: number;
  block: BlockItem;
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

function isPageBackgroundBox(box: RectBox, pageWidth: number, pageHeight: number): boolean {
  const w = Math.max(0, box.x1 - box.x0);
  const h = Math.max(0, box.y1 - box.y0);
  const area = w * h;
  const pageArea = Math.max(1, pageWidth * pageHeight);
  return area >= pageArea * 0.78 || (w >= pageWidth * 0.94 && h >= pageHeight * 0.8);
}

function isHugeMarginRule(box: RectBox, pageWidth: number, pageHeight: number): boolean {
  const h = Math.max(0, box.y1 - box.y0);
  const w = Math.max(0, box.x1 - box.x0);
  const isNearTopOrBottom = box.y0 > pageHeight * 0.94 || box.y1 < pageHeight * 0.06;
  return isNearTopOrBottom && h <= 6 && w > pageWidth * 0.4;
}

function boxesOverlapOrNear(a: RectBox, b: RectBox, gap: number): boolean {
  return !(
    a.x1 + gap < b.x0 ||
    b.x1 + gap < a.x0 ||
    a.y1 + gap < b.y0 ||
    b.y1 + gap < a.y0
  );
}

function unionBoxes(a: RectBox, b: RectBox): RectBox {
  return {
    x0: Math.min(a.x0, b.x0),
    y0: Math.min(a.y0, b.y0),
    x1: Math.max(a.x1, b.x1),
    y1: Math.max(a.y1, b.y1),
  };
}

function pointInBox(x: number, y: number, b: RectBox, pad = 0): boolean {
  return x >= b.x0 - pad && x <= b.x1 + pad && y >= b.y0 - pad && y <= b.y1 + pad;
}

function pushRectSegments(
  geom: PageGeometry,
  x0: number,
  y0: number,
  x1: number,
  y1: number,
  isFill: boolean,
  isStroke: boolean,
  isFillWhite: boolean,
  isStrokeWhite: boolean,
  pageWidth: number,
  pageHeight: number
) {
  const minX = Math.min(x0, x1);
  const maxX = Math.max(x0, x1);
  const minY = Math.min(y0, y1);
  const maxY = Math.max(y0, y1);
  const width = maxX - minX;
  const height = maxY - minY;
  const box: RectBox = { x0: minX, y0: minY, x1: maxX, y1: maxY };

  if (width < 0.5 && height < 0.5) return;
  if (isPageBackgroundBox(box, pageWidth, pageHeight)) return;
  if (isHugeMarginRule(box, pageWidth, pageHeight)) return;

  // Thin horizontal filled bar or horizontal stroked box -> underline & horizontal border candidate
  if (width >= 3.5 && width <= pageWidth * 0.92 && height <= 3.5) {
    if ((isFill && !isFillWhite) || (isStroke && !isStrokeWhite)) {
      const seg: HSegment = { x0: minX, x1: maxX, y: (minY + maxY) / 2 };
      geom.underlines.push(seg);
      if (width >= 16) geom.hLines.push(seg);
    }
    return;
  }

  // Thin vertical filled bar or vertical border
  if (height >= 4 && height <= pageHeight * 0.85 && width <= 3.5) {
    if ((isFill && !isFillWhite) || (isStroke && !isStrokeWhite)) {
      geom.vLines.push({ x: (minX + maxX) / 2, y0: minY, y1: maxY });
    }
    return;
  }

  // Stroked rectangular frame -> emit its 4 border segments (table cell or chart frame!)
  if (isStroke && !isStrokeWhite && width >= 6 && height >= 6) {
    geom.hLines.push({ x0: minX, x1: maxX, y: minY });
    geom.hLines.push({ x0: minX, x1: maxX, y: maxY });
    geom.vLines.push({ x: minX, y0: minY, y1: maxY });
    geom.vLines.push({ x: maxX, y0: minY, y1: maxY });
  }

  // Non-white filled rectangle (bar chart bar, histogram column, shaded integral, header tint)
  if (isFill && !isFillWhite && width >= 3 && height >= 4) {
    geom.graphics.push({ ...box, kind: 'vector' });
  }
}

function pushLineSegments(
  geom: PageGeometry,
  x0: number,
  y0: number,
  x1: number,
  y1: number,
  pageWidth: number,
  pageHeight: number
) {
  const minX = Math.min(x0, x1);
  const maxX = Math.max(x0, x1);
  const minY = Math.min(y0, y1);
  const maxY = Math.max(y0, y1);
  const width = maxX - minX;
  const height = maxY - minY;
  const box: RectBox = { x0: minX, y0: minY, x1: maxX, y1: maxY };

  if (width < 1.5 && height < 1.5) return;
  if (isHugeMarginRule(box, pageWidth, pageHeight)) return;

  // Horizontal line
  if (height <= 1.2 && width >= 3.5 && width <= pageWidth * 0.92) {
    const seg: HSegment = { x0: minX, x1: maxX, y: (y0 + y1) / 2 };
    geom.underlines.push(seg);
    if (width >= 16) geom.hLines.push(seg);
    return;
  }

  // Vertical line
  if (width <= 1.2 && height >= 6 && height <= pageHeight * 0.85) {
    geom.vLines.push({ x: (x0 + x1) / 2, y0: minY, y1: maxY });
    return;
  }

  // Diagonal line (arrows in bảng biến thiên, geometry edges, plotted linear segments, triangles)
  if (width >= 2.5 && height >= 2.5) {
    geom.graphics.push({ ...box, kind: 'diag' });
  }
}

function analyzeSubpath(
  points: Array<[number, number]>,
  hasCurves: boolean,
  curvePoints: Array<[number, number]>,
  paintOp: number,
  isFillWhite: boolean,
  isStrokeWhite: boolean,
  ctm: Matrix6,
  pageWidth: number,
  pageHeight: number,
  geom: PageGeometry
) {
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

  if (!isStroke && !isFill) return;
  if (isStroke && isStrokeWhite && (!isFill || isFillWhite)) return;
  if (isFill && isFillWhite && (!isStroke || isStrokeWhite)) return;

  const transformed = points.map(([x, y]) => applyMatrix(ctm, x, y));

  // Any path containing Bezier curves is a math graph/arc/pie chart/arrow/circle
  if (hasCurves && curvePoints.length > 0) {
    const tCurve = curvePoints.map(([x, y]) => applyMatrix(ctm, x, y));
    let minX = Infinity;
    let maxX = -Infinity;
    let minY = Infinity;
    let maxY = -Infinity;
    for (const [x, y] of tCurve) {
      if (x < minX) minX = x;
      if (x > maxX) maxX = x;
      if (y < minY) minY = y;
      if (y > maxY) maxY = y;
    }
    const box: RectBox = { x0: minX, y0: minY, x1: maxX, y1: maxY };
    if (
      !isPageBackgroundBox(box, pageWidth, pageHeight) &&
      (maxX - minX >= 4 || maxY - minY >= 4)
    ) {
      geom.graphics.push({ ...box, kind: 'curve' });
    }
  }

  if (transformed.length < 2) return;

  // Detect axis-aligned rectangle paths (4 or 5 points)
  if (transformed.length >= 4 && transformed.length <= 5 && !hasCurves) {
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
    const allAxisAligned = transformed.every(
      ([x, y]) =>
        (Math.abs(x - minX) <= 1.2 || Math.abs(x - maxX) <= 1.2) &&
        (Math.abs(y - minY) <= 1.2 || Math.abs(y - maxY) <= 1.2)
    );
    if (allAxisAligned) {
      pushRectSegments(
        geom,
        minX,
        minY,
        maxX,
        maxY,
        isFill,
        isStroke,
        isFillWhite,
        isStrokeWhite,
        pageWidth,
        pageHeight
      );
      return;
    }
  }

  // Straight edges
  if (isStroke && !isStrokeWhite) {
    for (let i = 0; i < transformed.length - 1; i += 1) {
      const [x0, y0] = transformed[i];
      const [x1, y1] = transformed[i + 1];
      pushLineSegments(geom, x0, y0, x1, y1, pageWidth, pageHeight);
    }
  }

  // Filled polygons (arrows, triangles, shaded regions under curves)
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
    pushRectSegments(
      geom,
      minX,
      minY,
      maxX,
      maxY,
      true,
      false,
      false,
      true,
      pageWidth,
      pageHeight
    );
  }
}

function extractDrawBufferGeometry(
  data: Float32Array | number[],
  paintOp: number,
  isFillWhite: boolean,
  isStrokeWhite: boolean,
  ctm: Matrix6,
  pageWidth: number,
  pageHeight: number,
  geom: PageGeometry
) {
  let subpath: Array<[number, number]> = [];
  let curvePoints: Array<[number, number]> = [];
  let hasCurves = false;

  const flush = () => {
    if (subpath.length >= 2 || (hasCurves && curvePoints.length > 0)) {
      analyzeSubpath(
        subpath,
        hasCurves,
        curvePoints,
        paintOp,
        isFillWhite,
        isStrokeWhite,
        ctm,
        pageWidth,
        pageHeight,
        geom
      );
    }
    subpath = [];
    curvePoints = [];
    hasCurves = false;
  };

  for (let i = 0; i < data.length; ) {
    const drawOp = data[i++];
    if (drawOp === DRAW_MOVE_TO) {
      flush();
      const x = data[i++];
      const y = data[i++];
      if (Number.isFinite(x) && Number.isFinite(y)) {
        subpath.push([x, y]);
        curvePoints.push([x, y]);
      }
    } else if (drawOp === DRAW_LINE_TO) {
      const x = data[i++];
      const y = data[i++];
      if (Number.isFinite(x) && Number.isFinite(y)) {
        subpath.push([x, y]);
        curvePoints.push([x, y]);
      }
    } else if (drawOp === DRAW_CURVE_TO) {
      hasCurves = true;
      const x1 = data[i++];
      const y1 = data[i++];
      const x2 = data[i++];
      const y2 = data[i++];
      const x3 = data[i++];
      const y3 = data[i++];
      if (Number.isFinite(x1) && Number.isFinite(y1)) curvePoints.push([x1, y1]);
      if (Number.isFinite(x2) && Number.isFinite(y2)) curvePoints.push([x2, y2]);
      if (Number.isFinite(x3) && Number.isFinite(y3)) curvePoints.push([x3, y3]);
    } else if (drawOp === DRAW_QUAD_CURVE_TO) {
      hasCurves = true;
      const x1 = data[i++];
      const y1 = data[i++];
      const x2 = data[i++];
      const y2 = data[i++];
      if (Number.isFinite(x1) && Number.isFinite(y1)) curvePoints.push([x1, y1]);
      if (Number.isFinite(x2) && Number.isFinite(y2)) curvePoints.push([x2, y2]);
    } else if (drawOp === DRAW_CLOSE_PATH) {
      if (subpath.length >= 2) subpath.push(subpath[0]);
      flush();
    } else {
      break;
    }
  }
  flush();
}

/**
 * Single pass over a PDF page operator list collecting:
 * - horizontal underline rules
 * - horizontal & vertical table/axis lines
 * - vector curves, diagonals, bars, polygons
 * - embedded raster images (XObjects / inline images)
 */
async function extractPageGeometry(
  page: pdfjsLib.PDFPageProxy,
  pageWidth: number,
  pageHeight: number
): Promise<PageGeometry> {
  const geom: PageGeometry = {
    underlines: [],
    hLines: [],
    vLines: [],
    graphics: [],
  };

  const opList = await page.getOperatorList();
  const OPS = pdfjsLib.OPS;

  let ctm: Matrix6 = [1, 0, 0, 1, 0, 0];
  let fillWhite = false;
  let strokeWhite = false;
  const stateStack: Array<{ ctm: Matrix6; fillWhite: boolean; strokeWhite: boolean }> = [];

  let pendingPoints: Array<[number, number]> = [];
  let pendingRects: Array<[number, number, number, number]> = [];
  let pendingCurvePoints: Array<[number, number]> = [];
  let pendingHasCurves = false;

  const flushPending = (paintOp: number) => {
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

    if (pendingPoints.length >= 2 || pendingHasCurves) {
      analyzeSubpath(
        pendingPoints,
        pendingHasCurves,
        pendingCurvePoints,
        paintOp,
        fillWhite,
        strokeWhite,
        ctm,
        pageWidth,
        pageHeight,
        geom
      );
    }

    for (const [rx, ry, rw, rh] of pendingRects) {
      const [x0, y0] = applyMatrix(ctm, rx, ry);
      const [x1, y1] = applyMatrix(ctm, rx + rw, ry + rh);
      pushRectSegments(
        geom,
        x0,
        y0,
        x1,
        y1,
        isFill,
        isStroke,
        fillWhite,
        strokeWhite,
        pageWidth,
        pageHeight
      );
    }

    pendingPoints = [];
    pendingRects = [];
    pendingCurvePoints = [];
    pendingHasCurves = false;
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
          ctm = multiplyMatrix(ctm, args.slice(0, 6) as Matrix6);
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

      case OPS.paintImageXObject:
      case OPS.paintInlineImageXObject:
      case OPS.paintImageXObjectRepeat: {
        const p0 = applyMatrix(ctm, 0, 0);
        const p1 = applyMatrix(ctm, 1, 0);
        const p2 = applyMatrix(ctm, 0, 1);
        const p3 = applyMatrix(ctm, 1, 1);
        const box: RectBox = {
          x0: Math.min(p0[0], p1[0], p2[0], p3[0]),
          y0: Math.min(p0[1], p1[1], p2[1], p3[1]),
          x1: Math.max(p0[0], p1[0], p2[0], p3[0]),
          y1: Math.max(p0[1], p1[1], p2[1], p3[1]),
        };
        const w = box.x1 - box.x0;
        const h = box.y1 - box.y0;
        if (
          w >= 20 &&
          h >= 20 &&
          !isPageBackgroundBox(box, pageWidth, pageHeight)
        ) {
          geom.graphics.push({ ...box, kind: 'image' });
        }
        break;
      }

      case OPS.constructPath: {
        if (!Array.isArray(args) || args.length < 2) break;
        const paintOp = args[0];
        const pathData = args[1];

        // pdfjs-dist v6 format: [paintOp, [Float32Array], minMax]
        if (typeof paintOp === 'number' && paintOp !== OPS.endPath) {
          if (Array.isArray(pathData) && pathData[0] && 'length' in pathData[0]) {
            extractDrawBufferGeometry(
              pathData[0] as Float32Array | number[],
              paintOp,
              fillWhite,
              strokeWhite,
              ctm,
              pageWidth,
              pageHeight,
              geom
            );
          } else if (pathData instanceof Float32Array) {
            extractDrawBufferGeometry(
              pathData,
              paintOp,
              fillWhite,
              strokeWhite,
              ctm,
              pageWidth,
              pageHeight,
              geom
            );
          }
        } else if (Array.isArray(paintOp) && Array.isArray(pathData)) {
          // pdfjs-dist v3/v4 compatibility: [opsArray, coordsArray, minMax]
          let cIdx = 0;
          const pts: Array<[number, number]> = [];
          const cPts: Array<[number, number]> = [];
          let hasC = false;
          for (const subOp of paintOp) {
            if (subOp === OPS.moveTo) {
              const x = pathData[cIdx++] as number;
              const y = pathData[cIdx++] as number;
              pts.push([x, y]);
              cPts.push([x, y]);
            } else if (subOp === OPS.lineTo) {
              const x = pathData[cIdx++] as number;
              const y = pathData[cIdx++] as number;
              pts.push([x, y]);
              cPts.push([x, y]);
            } else if (subOp === OPS.curveTo) {
              hasC = true;
              for (let k = 0; k < 3; k += 1) {
                cPts.push([pathData[cIdx++] as number, pathData[cIdx++] as number]);
              }
            } else if (subOp === OPS.curveTo2 || subOp === OPS.curveTo3) {
              hasC = true;
              for (let k = 0; k < 2; k += 1) {
                cPts.push([pathData[cIdx++] as number, pathData[cIdx++] as number]);
              }
            } else if (subOp === OPS.rectangle) {
              const rx = pathData[cIdx++] as number;
              const ry = pathData[cIdx++] as number;
              const rw = pathData[cIdx++] as number;
              const rh = pathData[cIdx++] as number;
              const [x0, y0] = applyMatrix(ctm, rx, ry);
              const [x1, y1] = applyMatrix(ctm, rx + rw, ry + rh);
              pushRectSegments(
                geom,
                x0,
                y0,
                x1,
                y1,
                !fillWhite,
                !strokeWhite,
                fillWhite,
                strokeWhite,
                pageWidth,
                pageHeight
              );
            }
          }
          if (pts.length >= 2 || hasC) {
            analyzeSubpath(
              pts,
              hasC,
              cPts,
              OPS.stroke,
              fillWhite,
              strokeWhite,
              ctm,
              pageWidth,
              pageHeight,
              geom
            );
          }
        }
        break;
      }

      case OPS.moveTo:
        if (Array.isArray(args) && args.length >= 2) {
          const x = args[0] as number;
          const y = args[1] as number;
          pendingPoints.push([x, y]);
          pendingCurvePoints.push([x, y]);
        }
        break;
      case OPS.lineTo:
        if (Array.isArray(args) && args.length >= 2) {
          const x = args[0] as number;
          const y = args[1] as number;
          pendingPoints.push([x, y]);
          pendingCurvePoints.push([x, y]);
        }
        break;
      case OPS.curveTo:
        pendingHasCurves = true;
        if (Array.isArray(args) && args.length >= 6) {
          pendingCurvePoints.push([args[0] as number, args[1] as number]);
          pendingCurvePoints.push([args[2] as number, args[3] as number]);
          pendingCurvePoints.push([args[4] as number, args[5] as number]);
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
        pendingCurvePoints = [];
        pendingHasCurves = false;
        break;
      default:
        break;
    }
  }

  return geom;
}

function clusterNumbers(values: number[], tol = 3.8): number[] {
  if (values.length === 0) return [];
  const sorted = [...values].sort((a, b) => a - b);
  const clusters: number[][] = [[sorted[0]]];
  for (let i = 1; i < sorted.length; i += 1) {
    const last = clusters[clusters.length - 1];
    if (sorted[i] - last[last.length - 1] <= tol) {
      last.push(sorted[i]);
    } else {
      clusters.push([sorted[i]]);
    }
  }
  return clusters.map((c) => c.reduce((s, v) => s + v, 0) / c.length);
}

function mergeRectsIntoClusters(boxes: RectBox[], gap = 14): RectBox[] {
  const active = boxes.map((b) => ({ ...b }));
  let merged = true;
  while (merged) {
    merged = false;
    for (let i = 0; i < active.length; i += 1) {
      for (let j = i + 1; j < active.length; j += 1) {
        if (boxesOverlapOrNear(active[i], active[j], gap)) {
          active[i] = unionBoxes(active[i], active[j]);
          active.splice(j, 1);
          merged = true;
          break;
        }
      }
      if (merged) break;
    }
  }
  return active;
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
      if (overlap >= Math.min(width * 0.4, 8)) {
        return true;
      }
    }
  }

  return coveredWidth >= Math.min(width * 0.4, 8);
}

function splitRunByUnderlineSegments(
  run: Omit<PdfRun, 'underlined'>,
  segments: HSegment[]
): PdfRun[] {
  const str = run.str;
  if (!str.trim()) return [{ ...run, underlined: false }];

  const width = run.x1 - run.x0;
  const h = Math.max(6, run.h);
  const minLineY = run.y - h * 0.55;
  const maxLineY = run.y + h * 0.16;

  const matching = segments.filter((seg) => {
    if (seg.y < minLineY || seg.y > maxLineY) return false;
    return Math.min(run.x1, seg.x1) - Math.max(run.x0, seg.x0) >= 2.5;
  });

  if (matching.length === 0) return [{ ...run, underlined: false }];
  if (str.length <= 2 || width <= 0.5) {
    return [{ ...run, underlined: isRunUnderlinedBySegments(run, matching) }];
  }

  const charCount = str.length;
  const charW = width / charCount;
  const flags: boolean[] = new Array(charCount).fill(false);

  for (let i = 0; i < charCount; i += 1) {
    if (/\s/.test(str[i])) continue;
    const cMid = run.x0 + (i + 0.5) * charW;
    for (const seg of matching) {
      if (cMid >= seg.x0 - 0.8 && cMid <= seg.x1 + 0.8) {
        flags[i] = true;
        break;
      }
    }
  }

  if (!flags.some(Boolean)) return [{ ...run, underlined: false }];
  const nonSpaceChars = str
    .split('')
    .map((c, idx) => ({ c, u: flags[idx] }))
    .filter((x) => !/\s/.test(x.c));
  if (nonSpaceChars.every((x) => x.u)) {
    return [{ ...run, underlined: true }];
  }

  const out: PdfRun[] = [];
  let start = 0;
  let curU = flags[0];
  for (let i = 1; i <= charCount; i += 1) {
    const isEnd = i === charCount;
    const nextU = isEnd ? !curU : flags[i];
    if (!isEnd && /\s/.test(str[i])) continue;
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

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

function formatRunsPlain(runs: PdfRun[]): string {
  if (runs.length === 0) return '';
  const sorted = [...runs].sort((a, b) => {
    const dy = b.y - a.y;
    if (Math.abs(dy) > 3.5) return dy;
    return a.x0 - b.x0;
  });

  // Group into lines inside the cell so multi-line cells render cleanly
  const lines: PdfRun[][] = [];
  for (const r of sorted) {
    const last = lines[lines.length - 1];
    if (last && Math.abs(r.y - last[0].y) <= Math.max(3.5, last[0].h * 0.5)) {
      last.push(r);
    } else {
      lines.push([r]);
    }
  }

  return lines
    .map((line) => {
      line.sort((a, b) => a.x0 - b.x0);
      let s = '';
      for (let i = 0; i < line.length; i += 1) {
        const cur = line[i];
        const prev = i > 0 ? line[i - 1] : null;
        if (prev && cur.x0 - prev.x1 >= 1.5 && !/\s$/.test(s) && !/^\s/.test(cur.str)) {
          s += ' ';
        }
        s += cur.str;
      }
      return s.replace(/\u00A0/g, ' ').replace(/\s+/g, ' ').trim();
    })
    .filter(Boolean)
    .join('\n');
}

function isProtectedExamText(text: string): boolean {
  const t = text.trim();
  if (!t) return false;
  if (/^Câu\s+\d+\s*[.:)]/i.test(t)) return true;
  if (/^PHẦN\s+(?:I{1,3}|[123])\b/i.test(t)) return true;
  if (/^(?:ĐỀ|MÃ\s*ĐỀ)\s*(?:SỐ\s*)?[A-Za-z0-9]+/i.test(t)) return true;
  if (/^Đáp\s*án\s*[:.]/i.test(t)) return true;
  if (/^[A-D]\.\s+\S+/.test(t) && t.length >= 4) return true;
  if (/^[a-d]\)\s+\S+/.test(t) && t.length >= 5) return true;
  return false;
}

function formatLineMarked(line: PdfLine): string {
  const sorted = [...line.runs].sort((a, b) => a.x0 - b.x0);
  if (sorted.length === 0) return '';

  let totalChars = 0;
  let totalWidth = 0;
  for (const r of sorted) {
    const len = r.str.trim().length;
    if (len > 0 && r.x1 > r.x0) {
      totalChars += len;
      totalWidth += r.x1 - r.x0;
    }
  }
  const avgCharW =
    totalChars > 0 ? Math.max(3, totalWidth / totalChars) : Math.max(4, line.avgHeight * 0.48);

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
      tokens.push({ text: cur.str, underlined: cur.underlined });
    }
  }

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
    if (tok.text.trim().length === 0) {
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

interface DetectedTable {
  box: RectBox;
  xLines: number[]; // sorted ascending
  yLines: number[]; // sorted ascending (bottom to top in PDF space)
}

/**
 * Detect genuine rectangular grid tables from horizontal & vertical line segments.
 */
function detectGridTables(geom: PageGeometry): DetectedTable[] {
  // Build raw boxes from intersecting hLines & vLines
  const lineBoxes: RectBox[] = [];
  for (const h of geom.hLines) {
    lineBoxes.push({ x0: h.x0, x1: h.x1, y0: h.y - 1.5, y1: h.y + 1.5 });
  }
  for (const v of geom.vLines) {
    lineBoxes.push({ x0: v.x - 1.5, x1: v.x + 1.5, y0: v.y0, y1: v.y1 });
  }

  const clusters = mergeRectsIntoClusters(lineBoxes, 6);
  const tables: DetectedTable[] = [];

  for (const cluster of clusters) {
    const w = cluster.x1 - cluster.x0;
    const h = cluster.y1 - cluster.y0;
    if (w < 80 || h < 28) continue;

    const hs = geom.hLines.filter(
      (l) =>
        l.y >= cluster.y0 - 3 &&
        l.y <= cluster.y1 + 3 &&
        l.x1 >= cluster.x0 - 3 &&
        l.x0 <= cluster.x1 + 3 &&
        l.x1 - l.x0 >= Math.min(w * 0.45, 50)
    );
    const vs = geom.vLines.filter(
      (l) =>
        l.x >= cluster.x0 - 3 &&
        l.x <= cluster.x1 + 3 &&
        l.y1 >= cluster.y0 - 3 &&
        l.y0 <= cluster.y1 + 3 &&
        l.y1 - l.y0 >= Math.min(h * 0.45, 22)
    );

    const yLines = clusterNumbers(hs.map((l) => l.y), 4.5);
    const xLines = clusterNumbers(vs.map((l) => l.x), 4.5);

    // Must form at least a 2-row x 2-column grid (3x3 lines) OR an open-sided variation table frame (2x2 lines)
    if (yLines.length >= 2 && xLines.length >= 2) {
      tables.push({
        box: {
          x0: xLines[0],
          x1: xLines[xLines.length - 1],
          y0: yLines[0],
          y1: yLines[yLines.length - 1],
        },
        xLines,
        yLines,
      });
    }
  }

  return tables;
}

function hasComplexGraphicsInside(box: RectBox, geom: PageGeometry): boolean {
  // If a table grid contains curves, diagonal arrows (e.g., Bảng biến thiên ↗ ↘),
  // or embedded images, cropping it as a high-res image guarantees 100% visual accuracy!
  const inside = geom.graphics.filter(
    (g) =>
      g.kind !== 'vector' && // shaded header cell rects are fine in data tables
      g.x0 >= box.x0 - 5 &&
      g.x1 <= box.x1 + 5 &&
      g.y0 >= box.y0 - 5 &&
      g.y1 <= box.y1 + 5
  );
  return inside.length > 0;
}

function buildHtmlTableFromGrid(
  table: DetectedTable,
  rawRuns: PdfRun[]
): { html: string; plain: string; usedRunIndices: number[]; looksLikeOptionLayout: boolean } | null {
  const numRows = table.yLines.length - 1;
  const numCols = table.xLines.length - 1;
  if (numRows < 1 || numCols < 1 || numRows > 30 || numCols > 18) return null;

  // PDF y grows upward, so top row is highest index in yLines
  const grid: PdfRun[][][] = Array.from({ length: numRows }, () =>
    Array.from({ length: numCols }, () => [])
  );
  const usedRunIndices: number[] = [];

  for (let idx = 0; idx < rawRuns.length; idx += 1) {
    const r = rawRuns[idx];
    if (!r.str.trim()) continue;
    const cx = (r.x0 + r.x1) / 2;
    const cy = r.y + r.h * 0.28;
    if (!pointInBox(cx, cy, table.box, 2.5)) continue;

    // Locate column
    let col = -1;
    for (let c = 0; c < numCols; c += 1) {
      if (cx >= table.xLines[c] - 2 && cx <= table.xLines[c + 1] + 2) {
        col = c;
        break;
      }
    }
    // Locate row (inverted Y: r=0 is top row)
    let row = -1;
    for (let rr = 0; rr < numRows; rr += 1) {
      const yTop = table.yLines[table.yLines.length - 1 - rr];
      const yBot = table.yLines[table.yLines.length - 2 - rr];
      if (cy >= yBot - 2 && cy <= yTop + 2) {
        row = rr;
        break;
      }
    }

    if (row >= 0 && col >= 0) {
      grid[row][col].push(r);
      usedRunIndices.push(idx);
    }
  }

  // Must actually contain text cells to be a data table
  if (usedRunIndices.length < 2) return null;

  const cellTexts: string[][] = grid.map((row) => row.map((runs) => formatRunsPlain(runs)));
  const flatTexts = cellTexts.flat().filter(Boolean);
  if (flatTexts.length < 2) return null;

  // Detect variation table (Bảng biến thiên) or sign chart -> better rendered as crisp image!
  const joinedAll = flatTexts.join(' ');
  const hasVariationHeader =
    /Bảng\s*biến\s*thiên|f'\s*\(\s*x\s*\)|y'\b|g'\s*\(\s*x\s*\)|h'\s*\(\s*x\s*\)/i.test(joinedAll) ||
    flatTexts.some((t) => /^(?:x|y'|y|f'\(x\)|f\(x\)|g'\(x\)|g\(x\))$/i.test(t.trim()));
  const hasVariationSymbols =
    /[\u2197\u2198\u2191\u2193\u27F6\u2192\u21D7\u21D8∞]/.test(joinedAll) ||
    flatTexts.some((t) => /^[+\-−∞\s0]+$/.test(t.trim()) && /[+\-−]/.test(t));

  if (hasVariationHeader && hasVariationSymbols) {
    return null;
  }
  // Open-sided 1-row/1-col table that isn't a variation table should be ignored
  if (numRows < 2 || numCols < 2) {
    return null;
  }

  // Detect option / statement layout table (A. ... B. ... C. ... D. ...)
  const looksLikeOptionLayout =
    flatTexts.some((t) => /^A\.\s+/.test(t)) && flatTexts.some((t) => /^B\.\s+/.test(t));

  // Build crisp semantic HTML table
  const rowsHtml = cellTexts
    .map((row, rIdx) => {
      const tag = rIdx === 0 ? 'th' : 'td';
      const cells = row
        .map((txt) => `<${tag}>${escapeHtml(txt).replace(/\n/g, '<br />')}</${tag}>`)
        .join('');
      return `<tr>${cells}</tr>`;
    })
    .join('');

  const html = `<table>${rowsHtml}</table>`;
  const plain = cellTexts.map((row) => row.join(' | ')).join('\n');

  return { html, plain, usedRunIndices, looksLikeOptionLayout };
}

/**
 * Crop a PDF page rectangle at crisp resolution and return a compact JPEG data URL.
 */
function cropCanvasRegion(
  pageCanvas: HTMLCanvasElement,
  viewport: pdfjsLib.PageViewport,
  box: RectBox,
  padPt = 8
): string | null {
  const scale = viewport.scale || 1;
  const pageW = viewport.width;
  const pageH = viewport.height;

  // Convert PDF space (origin bottom-left, y up) to canvas pixel space (origin top-left, y down)
  const px0 = Math.max(0, Math.floor((box.x0 - padPt) * scale));
  const px1 = Math.min(pageW, Math.ceil((box.x1 + padPt) * scale));
  const py0 = Math.max(0, Math.floor(pageH - (box.y1 + padPt) * scale));
  const py1 = Math.min(pageH, Math.ceil(pageH - (box.y0 - padPt) * scale));

  const cw = Math.round(px1 - px0);
  const ch = Math.round(py1 - py0);
  if (cw < 16 || ch < 16) return null;

  // Limit max output width for compact crisp storage (fits Google Apps Script 600KB budget)
  const maxOutW = 760;
  const outScale = cw > maxOutW ? maxOutW / cw : 1;
  const ow = Math.max(1, Math.round(cw * outScale));
  const oh = Math.max(1, Math.round(ch * outScale));

  const outCanvas = document.createElement('canvas');
  outCanvas.width = ow;
  outCanvas.height = oh;
  const ctx = outCanvas.getContext('2d');
  if (!ctx) return null;

  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(0, 0, ow, oh);
  ctx.drawImage(pageCanvas, px0, py0, cw, ch, 0, 0, ow, oh);

  // Quick blank-white check by sampling pixels
  try {
    const sample = ctx.getImageData(0, 0, Math.min(ow, 160), Math.min(oh, 160)).data;
    let nonWhite = 0;
    for (let i = 0; i < sample.length; i += 16) {
      if (sample[i] < 245 || sample[i + 1] < 245 || sample[i + 2] < 245) {
        nonWhite += 1;
      }
    }
    if (nonWhite < 4) return null;
  } catch {
    // Ignore getImageData errors
  }

  return outCanvas.toDataURL('image/jpeg', 0.78);
}

/**
 * Check if a PDF chart/diagram bbox overlaps too much with an already-handled table box.
 */
function boxContainedInAny(box: RectBox, others: RectBox[], pad = 6): boolean {
  return others.some(
    (o) =>
      box.x0 >= o.x0 - pad &&
      box.x1 <= o.x1 + pad &&
      box.y0 >= o.y0 - pad &&
      box.y1 <= o.y1 + pad
  );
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
  let totalImagesExtracted = 0;
  let totalTablesExtracted = 0;

  try {
    for (let pageNum = 1; pageNum <= pdf.numPages; pageNum += 1) {
      const page = await pdf.getPage(pageNum);
      const viewport1 = page.getViewport({ scale: 1 });
      const pageWidth = viewport1.width || 595;
      const pageHeight = viewport1.height || 842;

      const [textContent, geom] = await Promise.all([
        page.getTextContent(),
        extractPageGeometry(page, pageWidth, pageHeight).catch(
          (): PageGeometry => ({ underlines: [], hLines: [], vLines: [], graphics: [] })
        ),
      ]);

      // 1. Collect text runs with underline flags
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
          geom.underlines
        );
        rawRuns.push(...splitRuns);
      }

      // 2. Detect data tables (accurate HTML <table>) vs complex/variation tables (image crop!)
      const gridTables = detectGridTables(geom);
      const consumedRunIdx = new Set<number>();
      const handledHtmlTableBoxes: RectBox[] = [];
      const imageCropRegions: RectBox[] = [];
      const positioned: PositionedBlock[] = [];

      for (const tbl of gridTables) {
        if (hasComplexGraphicsInside(tbl.box, geom)) {
          // Variation table (bảng biến thiên) or chart inside frame -> high-res image crop!
          imageCropRegions.push(tbl.box);
          continue;
        }

        const built = buildHtmlTableFromGrid(tbl, rawRuns);
        if (!built) {
          // Complex layout / variation table -> crop cleanly as image!
          imageCropRegions.push(tbl.box);
          continue;
        }

        if (built.looksLikeOptionLayout) {
          // Option table (A/B/C/D) — keep runs so normal underline/option parser handles them!
          continue;
        }

        handledHtmlTableBoxes.push(tbl.box);
        for (const idx of built.usedRunIndices) consumedRunIdx.add(idx);
        totalTablesExtracted += 1;
        positioned.push({
          topY: tbl.box.y1,
          block: {
            type: 'table',
            marked: built.html,
            plain: built.plain,
          },
        });
      }

      // 3. Detect non-table math charts, graphs, diagrams, histograms, embedded images
      const candidateGraphics: RectBox[] = geom.graphics.filter(
        (g) => !boxContainedInAny(g, handledHtmlTableBoxes, 4)
      );

      // Include axes lines (vertical + long horizontal) that belong to charts (not HTML tables)
      for (const v of geom.vLines) {
        const vb: RectBox = { x0: v.x - 1, x1: v.x + 1, y0: v.y0, y1: v.y1 };
        if (!boxContainedInAny(vb, handledHtmlTableBoxes, 4)) {
          candidateGraphics.push(vb);
        }
      }
      for (const h of geom.hLines) {
        const hb: RectBox = { x0: h.x0, x1: h.x1, y0: h.y - 1, y1: h.y + 1 };
        if (boxContainedInAny(hb, handledHtmlTableBoxes, 4)) continue;
        // Only treat horizontal line as chart axis if it's NOT directly underlining text
        const isTextUnderline = rawRuns.some((r) => {
          if (!r.str.trim()) return false;
          const overlap = Math.min(r.x1, h.x1) - Math.max(r.x0, h.x0);
          return overlap >= 6 && h.y >= r.y - Math.max(6, r.h) * 0.6 && h.y <= r.y + 2;
        });
        if (!isTextUnderline) {
          candidateGraphics.push(hb);
        }
      }

      const clusteredGraphics = mergeRectsIntoClusters(candidateGraphics, 16);
      for (const g of clusteredGraphics) {
        const w = g.x1 - g.x0;
        const h = g.y1 - g.y0;
        if (w < 26 || h < 26) continue;
        if (isPageBackgroundBox(g, pageWidth, pageHeight)) continue;
        if (boxContainedInAny(g, handledHtmlTableBoxes, 6)) continue;
        imageCropRegions.push(g);
      }

      // Merge any overlapping crop regions (e.g., variation table + outer frame)
      const finalCropBoxes = mergeRectsIntoClusters(imageCropRegions, 8).filter((b) => {
        const w = b.x1 - b.x0;
        const h = b.y1 - b.y0;
        return w >= 26 && h >= 26 && !isPageBackgroundBox(b, pageWidth, pageHeight);
      });

      // Expand crop boxes to catch nearby chart titles, axis labels, legends, and numbers
      // while NEVER swallowing question headers or option text!
      const expandedCropBoxes: RectBox[] = finalCropBoxes.map((rawBox) => {
        let box = { ...rawBox };
        for (const r of rawRuns) {
          const txt = r.str.trim();
          if (!txt || txt.length > 45 || isProtectedExamText(txt)) continue;
          const cx = (r.x0 + r.x1) / 2;
          const cy = r.y + r.h * 0.3;
          if (pointInBox(cx, cy, rawBox, 22)) {
            box = unionBoxes(box, {
              x0: r.x0,
              y0: r.y - 2,
              x1: r.x1,
              y1: r.y + r.h + 2,
            });
          }
        }
        return box;
      });

      // Mark text runs strictly inside a cropped graphic/chart box as consumed
      // (unless they are question headers / options / statements)
      for (let idx = 0; idx < rawRuns.length; idx += 1) {
        if (consumedRunIdx.has(idx)) continue;
        const r = rawRuns[idx];
        const txt = r.str.trim();
        if (!txt || isProtectedExamText(txt)) continue;
        const cx = (r.x0 + r.x1) / 2;
        const cy = r.y + r.h * 0.3;
        const insideChart = expandedCropBoxes.some((b) => pointInBox(cx, cy, b, 2));
        if (insideChart) {
          consumedRunIdx.add(idx);
        }
      }

      // 4. Lazily render PDF page once and crop every chart/diagram/variation-table box
      if (expandedCropBoxes.length > 0 && typeof document !== 'undefined') {
        try {
          const renderScale = Math.min(2.0, Math.max(1.4, 1100 / Math.max(1, pageWidth)));
          const hiViewport = page.getViewport({ scale: renderScale });
          const pageCanvas = document.createElement('canvas');
          pageCanvas.width = Math.ceil(hiViewport.width);
          pageCanvas.height = Math.ceil(hiViewport.height);
          const ctx = pageCanvas.getContext('2d');
          if (ctx) {
            ctx.fillStyle = '#FFFFFF';
            ctx.fillRect(0, 0, pageCanvas.width, pageCanvas.height);
            await page.render({
              canvas: pageCanvas,
              canvasContext: ctx,
              viewport: hiViewport,
            }).promise;

            for (const cropBox of expandedCropBoxes) {
              const dataUrl = cropCanvasRegion(pageCanvas, hiViewport, cropBox, 20);
              if (dataUrl) {
                totalImagesExtracted += 1;
                positioned.push({
                  topY: cropBox.y1,
                  block: {
                    type: 'line',
                    marked: `<img src="${dataUrl}" alt="Hình / biểu đồ minh họa" />`,
                    plain: '[Hình minh họa]',
                  },
                });
              }
            }
          }
        } catch {
          // Graceful fallback: keep text blocks even if canvas render fails
        }
      }

      // 5. Cluster remaining text runs into reading lines
      const remainingRuns = rawRuns.filter((_, idx) => !consumedRunIdx.has(idx));
      remainingRuns.sort((a, b) => {
        const dy = b.y - a.y;
        if (Math.abs(dy) > 2) return dy;
        return a.x0 - b.x0;
      });

      const lines: PdfLine[] = [];
      for (const run of remainingRuns) {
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

      for (const line of lines) {
        const marked = formatLineMarked(line);
        const plain = marked.replace(/\[\[U\]\]|\[\[\/U\]\]/g, '');
        if (!isIgnorablePageFooter(plain)) {
          positioned.push({
            topY: line.baselineY + line.avgHeight * 0.6,
            block: {
              type: 'line',
              marked,
              plain,
            },
          });
        }
      }

      // 6. Merge text lines, reconstructed HTML tables, and cropped chart images top-to-bottom!
      positioned.sort((a, b) => b.topY - a.topY);
      for (const item of positioned) {
        allBlocks.push(item.block);
      }
    }
  } finally {
    await loadingTask.destroy();
  }

  if (totalTextLength < 25 && totalImagesExtracted === 0) {
    throw new Error(
      'File PDF này không có văn bản có thể đọc được (có thể là file PDF scan/ảnh chụp). Vui lòng tải lên file Word (.docx) gốc hoặc PDF xuất trực tiếp từ Word/Google Docs.'
    );
  }

  const defaultName = file.name.replace(/\.pdf$/i, '').trim() || 'Đề thi mới';
  const result = parseExamBlocksFromList(defaultName, allBlocks, options, 0);

  if (totalImagesExtracted > 0 || totalTablesExtracted > 0) {
    const infoParts: string[] = [];
    if (totalImagesExtracted > 0) {
      infoParts.push(`${totalImagesExtracted} biểu đồ/hình vẽ/bảng biến thiên`);
    }
    if (totalTablesExtracted > 0) {
      infoParts.push(`${totalTablesExtracted} bảng số liệu`);
    }
    result.warnings = [
      `Đã tự động trích xuất ${infoParts.join(' và ')} từ PDF. Vui lòng xem trước từng câu và chọn tay các câu còn thiếu đáp án.`,
      ...result.warnings,
    ];
  }

  return result;
}
