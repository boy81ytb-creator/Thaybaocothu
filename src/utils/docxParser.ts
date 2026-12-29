import JSZip from 'jszip';
import type {
  BankConfig,
  Exam,
  ExamMode,
  OptionKey,
  Part1Option,
  Part1Question,
  Part2Question,
  Part2Statement,
  Part3Question,
  ScoringConfig,
  StatementKey,
} from '../types/exam';
import { generateUid } from './mathFormat';

export interface ParseDocxOptions {
  grade: string;
  mode: ExamMode;
  durationMinutes: number;
  scoring: ScoringConfig;
  bankConfig?: BankConfig;
}

export interface ParseDocxResult {
  exams: Exam[];
  warnings: string[];
  imageCount: number;
}

const U_START = '[[U]]';
const U_END = '[[/U]]';

const MATH_SYMBOL_MAP: Record<string, string> = {
  '≤': '\\le ',
  '≥': '\\ge ',
  '≠': '\\ne ',
  '≈': '\\approx ',
  '≡': '\\equiv ',
  '∞': '\\infty ',
  '∈': '\\in ',
  '∉': '\\notin ',
  '⊂': '\\subset ',
  '⊆': '\\subseteq ',
  '⊃': '\\supset ',
  '⊇': '\\supseteq ',
  '∪': '\\cup ',
  '∩': '\\cap ',
  '∅': '\\varnothing ',
  '∀': '\\forall ',
  '∃': '\\exists ',
  '⇒': '\\Rightarrow ',
  '⇔': '\\Leftrightarrow ',
  '→': '\\to ',
  '←': '\\leftarrow ',
  '⊥': '\\perp ',
  '∥': '\\parallel ',
  '∠': '\\angle ',
  '△': '\\triangle ',
  '°': '^\\circ ',
  '×': '\\times ',
  '÷': '\\div ',
  '±': '\\pm ',
  '∓': '\\mp ',
  '·': '\\cdot ',
  '⋅': '\\cdot ',
  '•': '\\cdot ',
  '…': '\\ldots ',
  '⋯': '\\cdots ',
  'ℝ': '\\mathbb{R}',
  'ℕ': '\\mathbb{N}',
  'ℤ': '\\mathbb{Z}',
  'ℚ': '\\mathbb{Q}',
  'ℂ': '\\mathbb{C}',
  'π': '\\pi ',
  'α': '\\alpha ',
  'β': '\\beta ',
  'γ': '\\gamma ',
  'δ': '\\delta ',
  'ε': '\\varepsilon ',
  'θ': '\\theta ',
  'λ': '\\lambda ',
  'μ': '\\mu ',
  'ρ': '\\rho ',
  'σ': '\\sigma ',
  'φ': '\\varphi ',
  'ω': '\\omega ',
  'Δ': '\\Delta ',
  'Ω': '\\Omega ',
  'Π': '\\Pi ',
  'Σ': '\\Sigma ',
  '∫': '\\int ',
  '∬': '\\iint ',
  '∑': '\\sum ',
  '∏': '\\prod ',
  '√': '\\sqrt{}',
  '′': "'",
  '″': "''",
  '−': '-',
  '–': '-',
  '∖': '\\setminus ',
  '\\': '\\setminus ',
  '¬': '\\neg ',
  '∧': '\\land ',
  '∨': '\\lor ',
};

function stripUnderlineMarkers(text: string): string {
  return text.replace(/\[\[U\]\]|\[\[\/U\]\]/g, '');
}

function hasUnderlineMarker(text: string): boolean {
  const regex = /\[\[U\]\]([\s\S]*?)\[\[\/U\]\]/g;
  let m: RegExpExecArray | null;
  while ((m = regex.exec(text)) !== null) {
    // Only count as underlined if there is real visible content (not just whitespace/tabs)
    const inner = m[1].replace(/<[^>]+>/g, '').trim();
    if (inner.length > 0) return true;
  }
  return false;
}

function cleanSpaces(text: string): string {
  return text
    .replace(/\u00A0/g, ' ')
    .replace(/[ \f\r\v]+/g, ' ')
    .replace(/ *\n */g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

function getLocalName(node: Node): string {
  if (node.nodeType !== Node.ELEMENT_NODE) return '';
  const el = node as Element;
  return el.localName || el.nodeName.replace(/^.*:/, '');
}

function findDirectChild(el: Element, localName: string): Element | null {
  for (let i = 0; i < el.childNodes.length; i += 1) {
    const child = el.childNodes[i];
    if (child.nodeType === Node.ELEMENT_NODE && getLocalName(child) === localName) {
      return child as Element;
    }
  }
  return null;
}

function findDirectChildren(el: Element, localName: string): Element[] {
  const out: Element[] = [];
  for (let i = 0; i < el.childNodes.length; i += 1) {
    const child = el.childNodes[i];
    if (child.nodeType === Node.ELEMENT_NODE && getLocalName(child) === localName) {
      out.push(child as Element);
    }
  }
  return out;
}

function getAttr(el: Element | null, names: string[]): string | null {
  if (!el) return null;
  for (const attr of Array.from(el.attributes)) {
    const local = attr.localName || attr.name.replace(/^.*:/, '');
    if (names.includes(attr.name) || names.includes(local)) {
      return attr.value;
    }
  }
  return null;
}

function convertMathTextToLatex(raw: string): string {
  let out = '';
  for (const ch of raw) {
    if (MATH_SYMBOL_MAP[ch]) {
      out += MATH_SYMBOL_MAP[ch];
    } else {
      out += ch;
    }
  }
  return out;
}

function ommlNodeToLatex(node: Node): string {
  if (node.nodeType === Node.TEXT_NODE) {
    return convertMathTextToLatex(node.nodeValue || '');
  }
  if (node.nodeType !== Node.ELEMENT_NODE) return '';

  const el = node as Element;
  const tag = getLocalName(el);

  const childrenLatex = (parent: Element | null): string => {
    if (!parent) return '';
    let result = '';
    for (let i = 0; i < parent.childNodes.length; i += 1) {
      result += ommlNodeToLatex(parent.childNodes[i]);
    }
    return result;
  };

  switch (tag) {
    case 'oMath':
    case 'oMathPara':
    case 'e':
      return childrenLatex(el);

    case 'r': {
      // Collect only m:t children inside m:r (skip m:rPr)
      const texts = findDirectChildren(el, 't');
      if (texts.length > 0) {
        return texts.map((t) => convertMathTextToLatex(t.textContent || '')).join('');
      }
      return '';
    }

    case 't':
      return convertMathTextToLatex(el.textContent || '');

    case 'f': {
      const fPr = findDirectChild(el, 'fPr');
      const fType = getAttr(findDirectChild(fPr || el, 'type'), ['val']);
      const num = childrenLatex(findDirectChild(el, 'num')).trim();
      const den = childrenLatex(findDirectChild(el, 'den')).trim();
      if (fType === 'noBar') {
        return `\\binom{${num}}{${den}}`;
      }
      return `\\frac{${num}}{${den}}`;
    }

    case 'sSup': {
      const base = childrenLatex(findDirectChild(el, 'e')).trim();
      const sup = childrenLatex(findDirectChild(el, 'sup')).trim();
      return `{${base}}^{${sup}}`;
    }

    case 'sSub': {
      const base = childrenLatex(findDirectChild(el, 'e')).trim();
      const sub = childrenLatex(findDirectChild(el, 'sub')).trim();
      return `{${base}}_{${sub}}`;
    }

    case 'sSubSup': {
      const base = childrenLatex(findDirectChild(el, 'e')).trim();
      const sub = childrenLatex(findDirectChild(el, 'sub')).trim();
      const sup = childrenLatex(findDirectChild(el, 'sup')).trim();
      return `{${base}}_{${sub}}^{${sup}}`;
    }

    case 'sPre': {
      const sub = childrenLatex(findDirectChild(el, 'sub')).trim();
      const sup = childrenLatex(findDirectChild(el, 'sup')).trim();
      const base = childrenLatex(findDirectChild(el, 'e')).trim();
      return `{}_{${sub}}^{${sup}}{${base}}`;
    }

    case 'rad': {
      const radPr = findDirectChild(el, 'radPr');
      const degHide = getAttr(radPr ? findDirectChild(radPr, 'degHide') : null, ['val']);
      const deg = childrenLatex(findDirectChild(el, 'deg')).trim();
      const body = childrenLatex(findDirectChild(el, 'e')).trim();
      if (deg && degHide !== '1' && degHide !== 'true') {
        return `\\sqrt[${deg}]{${body}}`;
      }
      return `\\sqrt{${body}}`;
    }

    case 'nary': {
      const naryPr = findDirectChild(el, 'naryPr');
      const chrEl = naryPr ? findDirectChild(naryPr, 'chr') : null;
      const chrVal = getAttr(chrEl, ['val']) || '∫';
      let op = '\\int';
      if (chrVal === '∑') op = '\\sum';
      else if (chrVal === '∏') op = '\\prod';
      else if (chrVal === '∬') op = '\\iint';
      else if (chrVal === '∭') op = '\\iiint';
      else if (chrVal === '∮') op = '\\oint';
      else if (chrVal === '⋃' || chrVal === '∪') op = '\\bigcup';
      else if (chrVal === '⋂' || chrVal === '∩') op = '\\bigcap';
      else if (chrVal === '∫') op = '\\int';

      const sub = childrenLatex(findDirectChild(el, 'sub')).trim();
      const sup = childrenLatex(findDirectChild(el, 'sup')).trim();
      const body = childrenLatex(findDirectChild(el, 'e')).trim();

      const limSub = sub ? `_{${sub}}` : '';
      const limSup = sup ? `^{${sup}}` : '';
      return `${op}${limSub}${limSup} ${body}`;
    }

    case 'd': {
      const dPr = findDirectChild(el, 'dPr');
      const begChr = getAttr(dPr ? findDirectChild(dPr, 'begChr') : null, ['val']);
      const endChr = getAttr(dPr ? findDirectChild(dPr, 'endChr') : null, ['val']);
      const open = begChr !== null ? begChr : '(';
      const close = endChr !== null ? endChr : ')';

      const mapDelim = (d: string, isOpen: boolean): string => {
        if (!d) return '.';
        if (d === '{') return '\\{';
        if (d === '}') return '\\}';
        if (d === '|') return '|';
        if (d === '‖') return '\\|';
        if (d === '(' || d === ')' || d === '[' || d === ']') return d;
        return isOpen ? d : d;
      };

      const elements = findDirectChildren(el, 'e');
      const innerParts = elements.map((e) => childrenLatex(e).trim());

      // Detect piecewise / system of equations: opening '{' with empty closing and eqArr inside
      if (open === '{' && (!close || close === '') && elements.length === 1) {
        const innerEqArr = findDirectChild(elements[0], 'eqArr');
        if (innerEqArr) {
          const rows = findDirectChildren(innerEqArr, 'e').map((r) => childrenLatex(r).trim());
          return `\\begin{cases} ${rows.join(' \\\\ ')} \\end{cases}`;
        }
        const innerM = findDirectChild(elements[0], 'm');
        if (innerM) {
          const rows = findDirectChildren(innerM, 'mr').map((mr) =>
            findDirectChildren(mr, 'e')
              .map((cell) => childrenLatex(cell).trim())
              .join(' & ')
          );
          return `\\begin{cases} ${rows.join(' \\\\ ')} \\end{cases}`;
        }
      }

      if (open === '[' && (!close || close === '') && elements.length === 1) {
        const innerEqArr = findDirectChild(elements[0], 'eqArr');
        if (innerEqArr) {
          const rows = findDirectChildren(innerEqArr, 'e').map((r) => childrenLatex(r).trim());
          return `\\left[\\begin{array}{l} ${rows.join(' \\\\ ')} \\end{array}\\right.`;
        }
      }

      return `\\left${mapDelim(open, true)} ${innerParts.join(', ')} \\right${mapDelim(close, false)}`;
    }

    case 'm': {
      const rows = findDirectChildren(el, 'mr').map((mr) =>
        findDirectChildren(mr, 'e')
          .map((cell) => childrenLatex(cell).trim())
          .join(' & ')
      );
      return `\\begin{matrix} ${rows.join(' \\\\ ')} \\end{matrix}`;
    }

    case 'eqArr': {
      const rows = findDirectChildren(el, 'e').map((r) => childrenLatex(r).trim());
      return `\\begin{aligned} ${rows.join(' \\\\ ')} \\end{aligned}`;
    }

    case 'func': {
      const fNameRaw = childrenLatex(findDirectChild(el, 'fName')).trim();
      const body = childrenLatex(findDirectChild(el, 'e')).trim();
      const lower = fNameRaw.replace(/\s+/g, '').toLowerCase();
      const knownFuncs = ['sin', 'cos', 'tan', 'cot', 'sec', 'csc', 'log', 'ln', 'lim', 'max', 'min', 'exp', 'arcsin', 'arccos', 'arctan'];
      const fn = knownFuncs.includes(lower) ? `\\${lower}` : fNameRaw;
      return `${fn} ${body}`;
    }

    case 'limLow': {
      const base = childrenLatex(findDirectChild(el, 'e')).trim();
      const lim = childrenLatex(findDirectChild(el, 'lim')).trim();
      const cleanBase = base.replace(/\s+/g, '').toLowerCase() === 'lim' ? '\\lim' : base;
      return `${cleanBase}_{${lim}}`;
    }

    case 'limUpp': {
      const base = childrenLatex(findDirectChild(el, 'e')).trim();
      const lim = childrenLatex(findDirectChild(el, 'lim')).trim();
      return `\\overset{${lim}}{${base}}`;
    }

    case 'acc': {
      const accPr = findDirectChild(el, 'accPr');
      const chrVal = getAttr(accPr ? findDirectChild(accPr, 'chr') : null, ['val']) || '^';
      const body = childrenLatex(findDirectChild(el, 'e')).trim();
      if (chrVal === '\u20D7' || chrVal === '→' || chrVal === '\u2192') {
        return `\\overrightarrow{${body}}`;
      }
      if (chrVal === '¯' || chrVal === '\u0304' || chrVal === '-') {
        return `\\overline{${body}}`;
      }
      if (chrVal === '~' || chrVal === '\u0303') {
        return `\\widetilde{${body}}`;
      }
      return `\\widehat{${body}}`;
    }

    case 'bar': {
      const barPr = findDirectChild(el, 'barPr');
      const pos = getAttr(barPr ? findDirectChild(barPr, 'pos') : null, ['val']);
      const body = childrenLatex(findDirectChild(el, 'e')).trim();
      return pos === 'bot' ? `\\underline{${body}}` : `\\overline{${body}}`;
    }

    case 'groupChr': {
      const gPr = findDirectChild(el, 'groupChrPr');
      const chrVal = getAttr(gPr ? findDirectChild(gPr, 'chr') : null, ['val']) || '';
      const pos = getAttr(gPr ? findDirectChild(gPr, 'pos') : null, ['val']) || 'bot';
      const body = childrenLatex(findDirectChild(el, 'e')).trim();
      if (chrVal === '→' || chrVal === '\u2192') {
        return `\\overrightarrow{${body}}`;
      }
      if (chrVal === '⏟' || pos === 'bot') {
        return `\\underbrace{${body}}`;
      }
      return `\\overbrace{${body}}`;
    }

    case 'rPr':
    case 'fPr':
    case 'radPr':
    case 'naryPr':
    case 'dPr':
    case 'mPr':
    case 'ctrlPr':
    case 'argPr':
    case 'accPr':
    case 'barPr':
    case 'groupChrPr':
      return '';

    default:
      return childrenLatex(el);
  }
}

function formatOmmlAsLatex(el: Element): string {
  const latex = ommlNodeToLatex(el).replace(/\s+/g, ' ').trim();
  if (!latex) return '';
  return `$${latex}$`;
}

/**
 * Compress an image extracted from word/media/* to base64 JPEG/WebP
 * with max width 700px and quality 0.75 so it stores cleanly in Google Sheet.
 */
async function compressImageBlobToBase64(blob: Blob, ext: string): Promise<string> {
  const lowerExt = ext.toLowerCase();
  if (lowerExt === 'wmf' || lowerExt === 'emf') {
    return '';
  }

  return new Promise((resolve) => {
    const objectUrl = URL.createObjectURL(blob);
    const img = new Image();
    img.onload = () => {
      try {
        const maxWidth = 700;
        let targetW = img.naturalWidth || img.width || 400;
        let targetH = img.naturalHeight || img.height || 300;
        if (targetW > maxWidth) {
          const ratio = maxWidth / targetW;
          targetW = Math.round(targetW * ratio);
          targetH = Math.round(targetH * ratio);
        }

        const canvas = document.createElement('canvas');
        canvas.width = targetW;
        canvas.height = targetH;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          URL.revokeObjectURL(objectUrl);
          resolve('');
          return;
        }
        // White background so transparent PNG math diagrams stay crisp in JPEG
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, 0, targetW, targetH);
        ctx.drawImage(img, 0, 0, targetW, targetH);

        const dataUrl = canvas.toDataURL('image/jpeg', 0.75);
        URL.revokeObjectURL(objectUrl);
        resolve(dataUrl);
      } catch {
        URL.revokeObjectURL(objectUrl);
        resolve('');
      }
    };
    img.onerror = () => {
      URL.revokeObjectURL(objectUrl);
      // Fallback: raw data URL if browser couldn't decode via canvas
      const reader = new FileReader();
      reader.onload = () => resolve(typeof reader.result === 'string' ? reader.result : '');
      reader.onerror = () => resolve('');
      reader.readAsDataURL(blob);
    };
    img.src = objectUrl;
  });
}

function getImageMime(ext: string): string {
  switch (ext.toLowerCase()) {
    case 'png':
      return 'image/png';
    case 'jpg':
    case 'jpeg':
      return 'image/jpeg';
    case 'gif':
      return 'image/gif';
    case 'webp':
      return 'image/webp';
    case 'svg':
      return 'image/svg+xml';
    default:
      return 'image/png';
  }
}

async function buildMediaMap(zip: JSZip): Promise<{
  relsMap: Record<string, string>;
  mediaDataUrls: Record<string, string>;
  imageCount: number;
}> {
  const relsMap: Record<string, string> = {};
  const relsFile = zip.file('word/_rels/document.xml.rels');
  if (relsFile) {
    const relsXml = await relsFile.async('text');
    const doc = new DOMParser().parseFromString(relsXml, 'application/xml');
    const rels = Array.from(doc.getElementsByTagName('Relationship'));
    for (const rel of rels) {
      const id = rel.getAttribute('Id');
      const target = rel.getAttribute('Target');
      if (id && target) {
        const normalized = target.replace(/^\/+/, '').replace(/^word\//i, '');
        relsMap[id] = `word/${normalized}`;
      }
    }
  }

  const mediaDataUrls: Record<string, string> = {};
  let imageCount = 0;

  const mediaPaths = Object.keys(zip.files).filter(
    (name) => /^word\/media\//i.test(name) && !zip.files[name].dir
  );

  for (const path of mediaPaths) {
    const ext = path.split('.').pop() || 'png';
    const file = zip.file(path);
    if (!file) continue;
    const rawBlob = await file.async('blob');
    const typedBlob = rawBlob.type ? rawBlob : new Blob([rawBlob], { type: getImageMime(ext) });
    const dataUrl = await compressImageBlobToBase64(typedBlob, ext);
    if (dataUrl) {
      mediaDataUrls[path] = dataUrl;
      imageCount += 1;
    }
  }

  return { relsMap, mediaDataUrls, imageCount };
}

function isRunUnderlined(runEl: Element): boolean {
  const rPr = findDirectChild(runEl, 'rPr');
  if (!rPr) return false;
  const uEl = findDirectChild(rPr, 'u');
  if (!uEl) return false;
  const val = getAttr(uEl, ['w:val', 'val']);
  if (val && val.toLowerCase() === 'none') return false;
  return true;
}

function extractImageRelIds(el: Element): string[] {
  const ids: string[] = [];
  const walker = (node: Element) => {
    const tag = getLocalName(node);
    if (tag === 'blip') {
      const rId = getAttr(node, ['r:embed', 'embed', 'r:link', 'link']);
      if (rId) ids.push(rId);
    } else if (tag === 'imagedata') {
      const rId = getAttr(node, ['r:id', 'id']);
      if (rId) ids.push(rId);
    }
    for (let i = 0; i < node.childNodes.length; i += 1) {
      const c = node.childNodes[i];
      if (c.nodeType === Node.ELEMENT_NODE) walker(c as Element);
    }
  };
  walker(el);
  return ids;
}

function extractParagraphMarkedText(
  pEl: Element,
  relsMap: Record<string, string>,
  mediaDataUrls: Record<string, string>
): string {
  // Build raw segments with underline boolean so we can coalesce adjacent underlined runs cleanly
  const segments: Array<{ text: string; underlined: boolean }> = [];

  const pushSeg = (text: string, underlined: boolean) => {
    if (!text) return;
    segments.push({ text, underlined });
  };

  const walkNode = (node: Node, inheritedUnderline: boolean) => {
    if (node.nodeType !== Node.ELEMENT_NODE) return;
    const el = node as Element;
    const tag = getLocalName(el);

    if (tag === 'pPr' || tag === 'rPr' || tag === 'bookmarkStart' || tag === 'bookmarkEnd') {
      return;
    }

    if (tag === 'oMath' || tag === 'oMathPara') {
      const tex = formatOmmlAsLatex(el);
      if (tex) pushSeg(tex, inheritedUnderline);
      return;
    }

    if (tag === 'tab') {
      pushSeg('\t', false);
      return;
    }

    if (tag === 'br' || tag === 'cr') {
      pushSeg('\n', false);
      return;
    }

    if (tag === 'drawing' || tag === 'pict' || tag === 'object') {
      const rIds = extractImageRelIds(el);
      for (const rId of rIds) {
        const mediaPath = relsMap[rId];
        const dataUrl = mediaPath ? mediaDataUrls[mediaPath] : '';
        if (dataUrl) {
          pushSeg(`\n<img src="${dataUrl}" alt="Hình minh họa" />\n`, false);
        }
      }
      return;
    }

    if (tag === 'r') {
      const u = inheritedUnderline || isRunUnderlined(el);
      for (let i = 0; i < el.childNodes.length; i += 1) {
        const child = el.childNodes[i];
        if (child.nodeType !== Node.ELEMENT_NODE) continue;
        const cEl = child as Element;
        const cTag = getLocalName(cEl);
        if (cTag === 't') {
          pushSeg(cEl.textContent || '', u);
        } else if (cTag === 'tab') {
          pushSeg('\t', false);
        } else if (cTag === 'br' || cTag === 'cr') {
          pushSeg('\n', false);
        } else if (cTag === 'drawing' || cTag === 'pict' || cTag === 'object') {
          const rIds = extractImageRelIds(cEl);
          for (const rId of rIds) {
            const mediaPath = relsMap[rId];
            const dataUrl = mediaPath ? mediaDataUrls[mediaPath] : '';
            if (dataUrl) {
              pushSeg(`\n<img src="${dataUrl}" alt="Hình minh họa" />\n`, false);
            }
          }
        } else if (cTag === 'oMath' || cTag === 'oMathPara') {
          const tex = formatOmmlAsLatex(cEl);
          if (tex) pushSeg(tex, u);
        } else if (cTag === 'sym') {
          const ch = getAttr(cEl, ['w:char', 'char']);
          if (ch) {
            const code = parseInt(ch, 16);
            if (!Number.isNaN(code)) pushSeg(String.fromCharCode(code), u);
          }
        }
      }
      return;
    }

    // Recurse into wrapper elements (hyperlink, smartTag, sdt, sdtContent, ins, etc.)
    for (let i = 0; i < el.childNodes.length; i += 1) {
      walkNode(el.childNodes[i], inheritedUnderline);
    }
  };

  walkNode(pEl, false);

  // Merge adjacent segments with same underline status and ignore whitespace-only underlined tags
  let output = '';
  let inU = false;

  for (const seg of segments) {
    const isWhitespaceOnly = seg.text.trim().length === 0;
    const isImageOnly = /^(\s*<img\b[^>]*>\s*)+$/i.test(seg.text);
    const shouldU = seg.underlined && !isWhitespaceOnly && !isImageOnly;

    if (shouldU && !inU) {
      output += U_START;
      inU = true;
    } else if (!shouldU && inU && !isWhitespaceOnly) {
      output += U_END;
      inU = false;
    }
    output += seg.text;
  }

  if (inU) output += U_END;

  return output;
}

function escapeCellHtml(text: string): string {
  // Keep $...$, <img>, and [[U]]/[[/U]] untouched, escape raw angle brackets in plain text
  return text.replace(/</g, (m, offset, full) => {
    const slice = full.slice(offset);
    if (/^<img\b/i.test(slice)) return m;
    return '&lt;';
  });
}

function extractTableHtml(
  tblEl: Element,
  relsMap: Record<string, string>,
  mediaDataUrls: Record<string, string>
): string {
  const rows = findDirectChildren(tblEl, 'tr');
  if (rows.length === 0) return '';

  const rowsHtml: string[] = [];

  for (const tr of rows) {
    const cells = findDirectChildren(tr, 'tc');
    const cellsHtml: string[] = [];

    for (const tc of cells) {
      const tcPr = findDirectChild(tc, 'tcPr');
      const gridSpanVal = tcPr ? getAttr(findDirectChild(tcPr, 'gridSpan'), ['w:val', 'val']) : null;
      const colspan = gridSpanVal ? parseInt(gridSpanVal, 10) : 1;

      const cellLines: string[] = [];
      for (let i = 0; i < tc.childNodes.length; i += 1) {
        const child = tc.childNodes[i];
        if (child.nodeType !== Node.ELEMENT_NODE) continue;
        const cEl = child as Element;
        const tag = getLocalName(cEl);
        if (tag === 'p') {
          const text = extractParagraphMarkedText(cEl, relsMap, mediaDataUrls).trim();
          if (text) cellLines.push(escapeCellHtml(text));
        }
      }

      const spanAttr = colspan > 1 ? ` colspan="${colspan}"` : '';
      cellsHtml.push(`<td${spanAttr}>${cellLines.join('<br />')}</td>`);
    }

    if (cellsHtml.length > 0) {
      rowsHtml.push(`<tr>${cellsHtml.join('')}</tr>`);
    }
  }

  if (rowsHtml.length === 0) return '';
  return `<table><tbody>${rowsHtml.join('')}</tbody></table>`;
}

interface BlockItem {
  type: 'line' | 'table';
  marked: string;
  plain: string;
}

function detectExamHeader(plain: string): string | null {
  const trimmed = plain.trim();
  const m1 = trimmed.match(/^(ĐỀ\s*(?:SỐ\s*)?\d+(?:\s*[-–:]\s*.*)?)$/i);
  if (m1 && trimmed.length <= 60) {
    return m1[1].replace(/\s+/g, ' ').trim();
  }
  const m2 = trimmed.match(/^(MÃ\s*ĐỀ\s*(?:THI)?\s*[:\-–]?\s*[A-Za-z0-9]+)$/i);
  if (m2 && trimmed.length <= 60) {
    return m2[1].replace(/\s+/g, ' ').trim();
  }
  return null;
}

type SectionKey = 'none' | 'part1' | 'part2' | 'part3';

function detectSectionHeader(plain: string): SectionKey | null {
  const upper = plain.trim().toUpperCase().replace(/\s+/g, ' ');
  if (upper.length > 140) return null;

  // Check Part III first so "PHẦN III" never matches "PHẦN I" or "PHẦN II"
  if (
    /^PHẦN\s*(?:III|3)\b/.test(upper) ||
    /^III[\.\)]\s*.*TRẢ\s*LỜI\s*NGẮN/.test(upper) ||
    /TRẢ\s*LỜI\s*NGẮN/.test(upper)
  ) {
    return 'part3';
  }
  if (
    /^PHẦN\s*(?:II|2)\b/.test(upper) ||
    /^II[\.\)]\s*.*TRẮC\s*NGHIỆM\s*ĐÚNG/.test(upper) ||
    /TRẮC\s*NGHIỆM\s*ĐÚNG/.test(upper) ||
    /ĐÚNG\s*[-–]\s*SAI/.test(upper)
  ) {
    return 'part2';
  }
  if (
    /^PHẦN\s*(?:I|1)\b/.test(upper) ||
    /^I[\.\)]\s*.*TRẮC\s*NGHIỆM\s*NHIỀU/.test(upper) ||
    /TRẮC\s*NGHIỆM\s*NHIỀU\s*(?:PHƯƠNG\s*ÁN\s*)?LỰA\s*CHỌN/.test(upper)
  ) {
    return 'part1';
  }
  return null;
}

/**
 * Split a line containing 1, 2, or 4 options (e.g. "A. ... \t B. ... \t C. ... \t D. ...")
 * Handles markers with underline tokens like [[U]]A.[[/U]] or [[U]]A[[/U]]. or A.
 */
function parsePart1OptionSegments(markedLine: string): Array<{
  key: OptionKey;
  rawPrefix: string;
  rawBody: string;
}> {
  const markerRegex =
    /(?:^|\t|\s{2,})((?:\[\[U\]\])?\s*([A-D])\s*(?:\[\[\/U\]\])?\s*\.(?:\[\[\/U\]\])?)/g;

  const matches: Array<{
    start: number;
    end: number;
    key: OptionKey;
    rawPrefix: string;
  }> = [];

  let m: RegExpExecArray | null;
  while ((m = markerRegex.exec(markedLine)) !== null) {
    const fullMatch = m[0];
    const prefix = m[1];
    const letter = m[2] as OptionKey;
    const prefixOffset = fullMatch.indexOf(prefix);
    matches.push({
      start: m.index + prefixOffset,
      end: m.index + fullMatch.length,
      key: letter,
      rawPrefix: prefix,
    });
  }

  if (matches.length === 0) return [];

  // Only treat as options if keys are valid distinct sequence starting with A or continuing
  const segments: Array<{ key: OptionKey; rawPrefix: string; rawBody: string }> = [];
  for (let i = 0; i < matches.length; i += 1) {
    const cur = matches[i];
    const nextStart = i + 1 < matches.length ? matches[i + 1].start : markedLine.length;
    const rawBody = markedLine.slice(cur.end, nextStart);
    segments.push({
      key: cur.key,
      rawPrefix: cur.rawPrefix,
      rawBody,
    });
  }

  return segments;
}

/**
 * Split a line containing a), b), c), d) (or a., b., c., d.) statements for Part II.
 */
function parsePart2StatementSegments(markedLine: string): Array<{
  key: StatementKey;
  rawPrefix: string;
  rawBody: string;
}> {
  const markerRegex =
    /(?:^|\t|\s{2,})((?:\[\[U\]\])?\s*([a-dA-D])\s*(?:\[\[\/U\]\])?\s*[\)\.](?:\[\[\/U\]\])?)/g;

  const matches: Array<{
    start: number;
    end: number;
    key: StatementKey;
    rawPrefix: string;
  }> = [];

  let m: RegExpExecArray | null;
  while ((m = markerRegex.exec(markedLine)) !== null) {
    const fullMatch = m[0];
    const prefix = m[1];
    const letter = m[2].toLowerCase() as StatementKey;
    const prefixOffset = fullMatch.indexOf(prefix);
    matches.push({
      start: m.index + prefixOffset,
      end: m.index + fullMatch.length,
      key: letter,
      rawPrefix: prefix,
    });
  }

  if (matches.length === 0) return [];

  const segments: Array<{ key: StatementKey; rawPrefix: string; rawBody: string }> = [];
  for (let i = 0; i < matches.length; i += 1) {
    const cur = matches[i];
    const nextStart = i + 1 < matches.length ? matches[i + 1].start : markedLine.length;
    const rawBody = markedLine.slice(cur.end, nextStart);
    segments.push({
      key: cur.key,
      rawPrefix: cur.rawPrefix,
      rawBody,
    });
  }

  return segments;
}

function parsePart1Question(blocks: BlockItem[], number: number): Part1Question {
  const stemParts: string[] = [];
  const optionsMap: Partial<Record<OptionKey, { text: string; isCorrect: boolean }>> = {};
  let currentOptKey: OptionKey | null = null;

  for (const block of blocks) {
    if (block.type === 'table') {
      const cleanTable = stripUnderlineMarkers(block.marked);
      if (currentOptKey && optionsMap[currentOptKey]) {
        optionsMap[currentOptKey]!.text += `\n${cleanTable}`;
      } else {
        stemParts.push(cleanTable);
      }
      continue;
    }

    const segs = parsePart1OptionSegments(block.marked);
    // Avoid mistaking random sentences with "A." inside stem when options haven't started
    const firstKey = segs[0]?.key;
    const looksLikeOptionStart =
      segs.length > 0 &&
      (currentOptKey !== null ||
        firstKey === 'A' ||
        segs.length >= 2);

    if (looksLikeOptionStart) {
      // Capture any text before the first option marker on the same line
      const firstPrefixPlain = stripUnderlineMarkers(segs[0].rawPrefix).trim();
      const markerPos = block.plain.indexOf(firstPrefixPlain);
      if (currentOptKey === null && markerPos > 0) {
        const prefixStem = block.plain.slice(0, markerPos).trim();
        if (prefixStem) stemParts.push(prefixStem);
      }

      for (const seg of segs) {
        const isUnderlined =
          hasUnderlineMarker(seg.rawPrefix) || hasUnderlineMarker(seg.rawBody);
        const cleanBody = cleanSpaces(stripUnderlineMarkers(seg.rawBody));
        optionsMap[seg.key] = {
          text: cleanBody,
          isCorrect: isUnderlined,
        };
        currentOptKey = seg.key;
      }
    } else {
      const cleanLine = cleanSpaces(stripUnderlineMarkers(block.marked));
      if (!cleanLine) continue;
      if (currentOptKey && optionsMap[currentOptKey]) {
        if (hasUnderlineMarker(block.marked)) {
          optionsMap[currentOptKey]!.isCorrect = true;
        }
        optionsMap[currentOptKey]!.text = `${optionsMap[currentOptKey]!.text}\n${cleanLine}`.trim();
      } else {
        stemParts.push(cleanLine);
      }
    }
  }

  const orderedKeys: OptionKey[] = ['A', 'B', 'C', 'D'];
  const options: Part1Option[] = [];
  let correctAnswer: OptionKey | '' = '';

  for (const key of orderedKeys) {
    const entry = optionsMap[key];
    if (entry) {
      options.push({ key, text: stripUnderlineMarkers(entry.text).trim() });
      if (entry.isCorrect && !correctAnswer) {
        correctAnswer = key;
      }
    }
  }

  const content = stripUnderlineMarkers(stemParts.join('\n')).trim();
  let warning = false;
  let warningReason = '';

  if (options.length < 4) {
    warning = true;
    warningReason = `Chỉ đọc được ${options.length}/4 phương án`;
  } else if (!correctAnswer) {
    warning = true;
    warningReason = 'Chưa nhận diện được đáp án đúng (chưa gạch chân)';
  }

  return {
    id: generateUid('p1'),
    number,
    content,
    options:
      options.length > 0
        ? options
        : orderedKeys.map((key) => ({ key, text: '' })),
    correctAnswer,
    warning,
    warningReason,
  };
}

function parsePart2Question(blocks: BlockItem[], number: number): Part2Question {
  const stemParts: string[] = [];
  const stmtMap: Partial<Record<StatementKey, { text: string; correct: boolean }>> = {};
  let currentKey: StatementKey | null = null;

  for (const block of blocks) {
    if (block.type === 'table') {
      const cleanTable = stripUnderlineMarkers(block.marked);
      if (currentKey && stmtMap[currentKey]) {
        stmtMap[currentKey]!.text += `\n${cleanTable}`;
      } else {
        stemParts.push(cleanTable);
      }
      continue;
    }

    const segs = parsePart2StatementSegments(block.marked);
    const firstKey = segs[0]?.key;
    const looksLikeStmt =
      segs.length > 0 &&
      (currentKey !== null || firstKey === 'a' || segs.length >= 2);

    if (looksLikeStmt) {
      const firstPrefixPlain = stripUnderlineMarkers(segs[0].rawPrefix).trim();
      const markerPos = block.plain.indexOf(firstPrefixPlain);
      if (currentKey === null && markerPos > 0) {
        const prefixStem = block.plain.slice(0, markerPos).trim();
        if (prefixStem) stemParts.push(prefixStem);
      }

      for (const seg of segs) {
        const isCorrect =
          hasUnderlineMarker(seg.rawPrefix) || hasUnderlineMarker(seg.rawBody);
        const cleanBody = cleanSpaces(stripUnderlineMarkers(seg.rawBody));
        stmtMap[seg.key] = {
          text: cleanBody,
          correct: isCorrect,
        };
        currentKey = seg.key;
      }
    } else {
      const cleanLine = cleanSpaces(stripUnderlineMarkers(block.marked));
      if (!cleanLine) continue;
      if (currentKey && stmtMap[currentKey]) {
        if (hasUnderlineMarker(block.marked)) {
          stmtMap[currentKey]!.correct = true;
        }
        stmtMap[currentKey]!.text = `${stmtMap[currentKey]!.text}\n${cleanLine}`.trim();
      } else {
        stemParts.push(cleanLine);
      }
    }
  }

  const orderedKeys: StatementKey[] = ['a', 'b', 'c', 'd'];
  const statements: Part2Statement[] = orderedKeys.map((key) => {
    const entry = stmtMap[key];
    return {
      key,
      text: entry ? stripUnderlineMarkers(entry.text).trim() : '',
      correct: entry ? entry.correct : false,
    };
  });

  const missingCount = orderedKeys.filter((k) => !stmtMap[k]).length;
  const anyTrue = statements.some((s) => s.correct === true);
  let warning = false;
  let warningReason = '';

  if (missingCount > 0) {
    warning = true;
    warningReason = `Chỉ đọc được ${4 - missingCount}/4 ý Đúng/Sai`;
  } else if (!anyTrue) {
    warning = true;
    warningReason = 'Chưa thấy ý nào gạch chân (tất cả đang đặt là Sai — kiểm tra lại nếu cần)';
  }

  return {
    id: generateUid('p2'),
    number,
    content: stripUnderlineMarkers(stemParts.join('\n')).trim(),
    statements,
    warning,
    warningReason,
  };
}

function parsePart3Question(blocks: BlockItem[], number: number): Part3Question {
  const stemParts: string[] = [];
  let correctAnswer = '';

  for (const block of blocks) {
    if (block.type === 'table') {
      stemParts.push(stripUnderlineMarkers(block.marked));
      continue;
    }

    const plainLine = stripUnderlineMarkers(block.marked);
    // Detect "Đáp án: ..." and strip it completely from student-facing content
    const ansRegex = /Đáp\s*án\s*:?\s*(.+)/i;
    const match = plainLine.match(ansRegex);
    if (match) {
      const extracted = match[1].replace(/\[\[U\]\]|\[\[\/U\]\]/g, '').trim();
      if (extracted) {
        correctAnswer = extracted.replace(/^\$|\$$/g, '').trim();
      }
      const before = plainLine.slice(0, match.index).trim();
      if (before) stemParts.push(cleanSpaces(before));
    } else {
      const cleaned = cleanSpaces(plainLine);
      if (cleaned) stemParts.push(cleaned);
    }
  }

  const content = stripUnderlineMarkers(stemParts.join('\n')).trim();
  const warning = !correctAnswer;
  const warningReason = warning ? 'Chưa tìm thấy dòng "Đáp án: ..."' : '';

  return {
    id: generateUid('p3'),
    number,
    content,
    correctAnswer,
    warning,
    warningReason,
  };
}

function parseExamBlocks(
  examName: string,
  blocks: BlockItem[],
  options: ParseDocxOptions
): Exam {
  const part1: Part1Question[] = [];
  const part2: Part2Question[] = [];
  const part3: Part3Question[] = [];

  let currentSection: SectionKey = 'part1'; // Default to part1 until header seen
  let currentQuestionNum: number | null = null;
  let currentQuestionBlocks: BlockItem[] = [];

  const flushQuestion = () => {
    if (currentQuestionNum === null || currentQuestionBlocks.length === 0) {
      currentQuestionBlocks = [];
      return;
    }

    if (currentSection === 'part1') {
      part1.push(parsePart1Question(currentQuestionBlocks, currentQuestionNum));
    } else if (currentSection === 'part2') {
      part2.push(parsePart2Question(currentQuestionBlocks, currentQuestionNum));
    } else if (currentSection === 'part3') {
      part3.push(parsePart3Question(currentQuestionBlocks, currentQuestionNum));
    }

    currentQuestionNum = null;
    currentQuestionBlocks = [];
  };

  for (const block of blocks) {
    if (block.type === 'line') {
      const sectionHit = detectSectionHeader(block.plain);
      if (sectionHit) {
        flushQuestion();
        currentSection = sectionHit;
        continue;
      }

      const qMatch = block.plain.trim().match(/^Câu\s+(\d+)\s*[\.\:\)]\s*/i);
      if (qMatch) {
        flushQuestion();
        currentQuestionNum = parseInt(qMatch[1], 10);

        // Strip "Câu X." prefix from marked string carefully so underline tags stay intact
        const strippedMarked = block.marked.replace(
          /^\s*(?:\[\[U\]\])?\s*Câu\s+\d+\s*(?:\[\[\/U\]\])?\s*[\.\:\)]?(?:\[\[\/U\]\])?\s*/i,
          ''
        );
        const strippedPlain = stripUnderlineMarkers(strippedMarked);
        if (strippedPlain.trim()) {
          currentQuestionBlocks.push({
            type: 'line',
            marked: strippedMarked,
            plain: strippedPlain,
          });
        }
        continue;
      }
    }

    if (currentQuestionNum !== null) {
      currentQuestionBlocks.push(block);
    }
  }

  flushQuestion();

  return {
    id: generateUid('exam'),
    grade: options.grade,
    code: examName,
    title: examName,
    mode: options.mode,
    durationMinutes: options.durationMinutes,
    scoring: { ...options.scoring },
    bankConfig: options.mode === 'bank' && options.bankConfig ? { ...options.bankConfig } : undefined,
    part1,
    part2,
    part3,
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  };
}

export async function parseDocxFile(
  file: File,
  options: ParseDocxOptions
): Promise<ParseDocxResult> {
  const buffer = await file.arrayBuffer();
  const zip = await JSZip.loadAsync(buffer);

  const docFile = zip.file('word/document.xml');
  if (!docFile) {
    throw new Error('Không tìm thấy nội dung word/document.xml trong file .docx.');
  }

  const warnings: string[] = [];
  const { relsMap, mediaDataUrls, imageCount } = await buildMediaMap(zip);
  const docXml = await docFile.async('text');
  const xmlDoc = new DOMParser().parseFromString(docXml, 'application/xml');

  const bodyEl = findDirectChild(xmlDoc.documentElement, 'body');
  if (!bodyEl) {
    throw new Error('Cấu trúc tài liệu Word không hợp lệ (thiếu thẻ body).');
  }

  const allBlocks: BlockItem[] = [];

  for (let i = 0; i < bodyEl.childNodes.length; i += 1) {
    const child = bodyEl.childNodes[i];
    if (child.nodeType !== Node.ELEMENT_NODE) continue;
    const el = child as Element;
    const tag = getLocalName(el);

    if (tag === 'p') {
      const markedParagraph = extractParagraphMarkedText(el, relsMap, mediaDataUrls);
      // Split manual line breaks (<w:br/> -> \n) into separate line blocks for accurate option/question parsing
      const subLines = markedParagraph.split('\n');
      for (const line of subLines) {
        const plain = stripUnderlineMarkers(line);
        if (plain.trim() || /<img\b/i.test(line)) {
          allBlocks.push({
            type: 'line',
            marked: line,
            plain,
          });
        }
      }
    } else if (tag === 'tbl') {
      const tableHtml = extractTableHtml(el, relsMap, mediaDataUrls);
      if (tableHtml) {
        allBlocks.push({
          type: 'table',
          marked: tableHtml,
          plain: '[Bảng số liệu]',
        });
      }
    }
  }

  // Group blocks into multiple exams if headers like "ĐỀ 1", "MÃ ĐỀ 101" appear
  const defaultName = file.name.replace(/\.docx$/i, '').trim() || 'Đề thi mới';
  const examGroups: Array<{ name: string; blocks: BlockItem[] }> = [];
  let currentGroup: { name: string; blocks: BlockItem[] } | null = null;

  for (const block of allBlocks) {
    if (block.type === 'line') {
      const examTitle = detectExamHeader(block.plain);
      if (examTitle) {
        if (currentGroup && currentGroup.blocks.length > 0) {
          examGroups.push(currentGroup);
        }
        currentGroup = { name: examTitle, blocks: [] };
        continue;
      }
    }

    if (!currentGroup) {
      currentGroup = { name: defaultName, blocks: [] };
    }
    currentGroup.blocks.push(block);
  }

  if (currentGroup && currentGroup.blocks.length > 0) {
    examGroups.push(currentGroup);
  }

  if (examGroups.length === 0) {
    throw new Error('Không đọc được nội dung câu hỏi nào từ file .docx.');
  }

  const parsedExams = examGroups
    .map((g) => parseExamBlocks(g.name, g.blocks, options))
    .filter((ex) => ex.part1.length > 0 || ex.part2.length > 0 || ex.part3.length > 0);

  if (parsedExams.length === 0) {
    throw new Error(
      'Không tìm thấy câu hỏi nào bắt đầu bằng "Câu 1.", "Câu 2."... Vui lòng kiểm tra định dạng file Word.'
    );
  }

  parsedExams.forEach((ex) => {
    const missingP1 = ex.part1.filter((q) => !q.correctAnswer).length;
    const missingP3 = ex.part3.filter((q) => !q.correctAnswer).length;
    if (missingP1 > 0) {
      warnings.push(`${ex.code}: ${missingP1} câu Phần I chưa nhận diện được đáp án đúng.`);
    }
    if (missingP3 > 0) {
      warnings.push(`${ex.code}: ${missingP3} câu Phần III chưa có đáp án.`);
    }
  });

  return {
    exams: parsedExams,
    warnings,
    imageCount,
  };
}
