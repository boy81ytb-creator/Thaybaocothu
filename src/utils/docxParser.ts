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
  if (!text) return false;
  const regex = /\[\[U\]\]([\s\S]*?)\[\[\/U\]\]/g;
  let m: RegExpExecArray | null;
  while ((m = regex.exec(text)) !== null) {
    // Only count as underlined if there is real visible content (text, digit, letter, math, or image)
    if (/<img\b/i.test(m[1])) return true;
    const inner = m[1].replace(/<[^>]+>/g, '').replace(/[\s\u00A0\t]/g, '');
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

/**
 * Check explicit <w:u> inside an <w:rPr> element.
 * Returns:
 *   true  -> explicitly underlined (<w:u/> or <w:u w:val="single|double|..."/>)
 *   false -> explicitly NOT underlined (<w:u w:val="none"/>)
 *   null  -> not specified (inherit from style/parent)
 */
function getExplicitUnderlineFromRPr(rPr: Element | null): boolean | null {
  if (!rPr) return null;
  const uEl = findDirectChild(rPr, 'u');
  if (!uEl) return null;
  const val = getAttr(uEl, ['w:val', 'val']);
  if (val && val.trim().toLowerCase() === 'none') return false;
  return true;
}

/**
 * Parse word/styles.xml to know which character/paragraph styles apply underline.
 */
async function buildStyleUnderlineMap(zip: JSZip): Promise<Record<string, boolean>> {
  const map: Record<string, boolean> = {};
  const stylesFile = zip.file('word/styles.xml');
  if (!stylesFile) return map;

  try {
    const xml = await stylesFile.async('text');
    const doc = new DOMParser().parseFromString(xml, 'application/xml');
    const styles = Array.from(doc.getElementsByTagName('*')).filter(
      (el) => getLocalName(el) === 'style'
    );

    const rawDef: Record<string, { explicit: boolean | null; basedOn: string | null }> = {};
    for (const styleEl of styles) {
      const styleId = getAttr(styleEl, ['w:styleId', 'styleId']);
      if (!styleId) continue;
      const rPr = findDirectChild(styleEl, 'rPr');
      const basedOnEl = findDirectChild(styleEl, 'basedOn');
      const basedOn = getAttr(basedOnEl, ['w:val', 'val']);
      rawDef[styleId] = {
        explicit: getExplicitUnderlineFromRPr(rPr),
        basedOn,
      };
    }

    const resolve = (id: string, visited = new Set<string>()): boolean => {
      if (id in map) return map[id];
      if (visited.has(id)) return false;
      visited.add(id);
      const def = rawDef[id];
      if (!def) return false;
      if (def.explicit !== null) {
        map[id] = def.explicit;
        return def.explicit;
      }
      if (def.basedOn) {
        const inherited = resolve(def.basedOn, visited);
        map[id] = inherited;
        return inherited;
      }
      map[id] = false;
      return false;
    };

    for (const id of Object.keys(rawDef)) {
      resolve(id);
    }
  } catch {
    // Ignore styles parse error
  }

  return map;
}

function isRunOrMathUnderlined(
  runEl: Element,
  styleUnderlineMap: Record<string, boolean>,
  fallbackUnderline = false
): boolean {
  const rPr = findDirectChild(runEl, 'rPr');
  if (rPr) {
    const explicit = getExplicitUnderlineFromRPr(rPr);
    if (explicit !== null) return explicit;

    const rStyleEl = findDirectChild(rPr, 'rStyle');
    const rStyleId = getAttr(rStyleEl, ['w:val', 'val']);
    if (rStyleId && rStyleId in styleUnderlineMap) {
      return styleUnderlineMap[rStyleId];
    }
  }
  return fallbackUnderline;
}

/**
 * Recursively convert OMML node to LaTeX AND detect whether any math run inside
 * has underline formatting (<w:rPr><w:u .../></w:rPr>).
 */
function ommlNodeToLatex(
  node: Node,
  styleUnderlineMap: Record<string, boolean>,
  underlineState: { found: boolean }
): string {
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
      result += ommlNodeToLatex(parent.childNodes[i], styleUnderlineMap, underlineState);
    }
    return result;
  };

  switch (tag) {
    case 'oMath':
    case 'oMathPara':
    case 'e':
      return childrenLatex(el);

    case 'r': {
      // Check underline inside math run's w:rPr
      if (isRunOrMathUnderlined(el, styleUnderlineMap, false)) {
        const textCheck = findDirectChildren(el, 't')
          .map((t) => t.textContent || '')
          .join('')
          .trim();
        if (textCheck.length > 0) {
          underlineState.found = true;
        }
      }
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

      const mapDelim = (d: string): string => {
        if (!d) return '.';
        if (d === '{') return '\\{';
        if (d === '}') return '\\}';
        if (d === '|') return '|';
        if (d === '‖') return '\\|';
        return d;
      };

      const elements = findDirectChildren(el, 'e');
      const innerParts = elements.map((e) => childrenLatex(e).trim());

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

      return `\\left${mapDelim(open)} ${innerParts.join(', ')} \\right${mapDelim(close)}`;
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
      const knownFuncs = [
        'sin',
        'cos',
        'tan',
        'cot',
        'sec',
        'csc',
        'log',
        'ln',
        'lim',
        'max',
        'min',
        'exp',
        'arcsin',
        'arccos',
        'arctan',
      ];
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

function formatOmmlAsLatex(
  el: Element,
  styleUnderlineMap: Record<string, boolean>
): { text: string; underlined: boolean } {
  const state = { found: false };
  const latex = ommlNodeToLatex(el, styleUnderlineMap, state).replace(/\s+/g, ' ').trim();
  if (!latex) return { text: '', underlined: false };
  return { text: `$${latex}$`, underlined: state.found };
}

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

/**
 * Extract paragraph text preserving run-level underline markers [[U]]...[[/U]].
 * CRITICAL: [[U]] NEVER bleeds across \t (tab) or \n (line break), so adjacent
 * options on the same line (A. ... \t B. ... \t C. ... \t D. ...) and multi-line
 * paragraphs are ALWAYS isolated accurately!
 */
function extractParagraphMarkedText(
  pEl: Element,
  relsMap: Record<string, string>,
  mediaDataUrls: Record<string, string>,
  styleUnderlineMap: Record<string, boolean>
): string {
  // Check paragraph style default underline (rare, but safe to respect)
  let pDefaultU = false;
  const pPr = findDirectChild(pEl, 'pPr');
  if (pPr) {
    const pStyleEl = findDirectChild(pPr, 'pStyle');
    const pStyleId = getAttr(pStyleEl, ['w:val', 'val']);
    if (pStyleId && styleUnderlineMap[pStyleId]) {
      pDefaultU = true;
    }
  }

  const segments: Array<{ text: string; underlined: boolean; isBreak?: boolean }> = [];

  const pushSeg = (text: string, underlined: boolean, isBreak = false) => {
    if (!text) return;
    segments.push({ text, underlined, isBreak });
  };

  const walkNode = (node: Node, inheritedUnderline: boolean) => {
    if (node.nodeType !== Node.ELEMENT_NODE) return;
    const el = node as Element;
    const tag = getLocalName(el);

    if (tag === 'pPr' || tag === 'rPr' || tag === 'bookmarkStart' || tag === 'bookmarkEnd') {
      return;
    }

    if (tag === 'oMath' || tag === 'oMathPara') {
      const { text, underlined } = formatOmmlAsLatex(el, styleUnderlineMap);
      if (text) pushSeg(text, inheritedUnderline || underlined);
      return;
    }

    if (tag === 'tab') {
      pushSeg('\t', false, true);
      return;
    }

    if (tag === 'br' || tag === 'cr') {
      pushSeg('\n', false, true);
      return;
    }

    if (tag === 'drawing' || tag === 'pict' || tag === 'object') {
      const rIds = extractImageRelIds(el);
      for (const rId of rIds) {
        const mediaPath = relsMap[rId];
        const dataUrl = mediaPath ? mediaDataUrls[mediaPath] : '';
        if (dataUrl) {
          pushSeg(`\n<img src="${dataUrl}" alt="Hình minh họa" />\n`, false, true);
        }
      }
      return;
    }

    if (tag === 'r') {
      const u = isRunOrMathUnderlined(el, styleUnderlineMap, inheritedUnderline);
      for (let i = 0; i < el.childNodes.length; i += 1) {
        const child = el.childNodes[i];
        if (child.nodeType !== Node.ELEMENT_NODE) continue;
        const cEl = child as Element;
        const cTag = getLocalName(cEl);
        if (cTag === 't') {
          pushSeg(cEl.textContent || '', u);
        } else if (cTag === 'tab') {
          pushSeg('\t', false, true);
        } else if (cTag === 'br' || cTag === 'cr') {
          pushSeg('\n', false, true);
        } else if (cTag === 'drawing' || cTag === 'pict' || cTag === 'object') {
          const rIds = extractImageRelIds(cEl);
          for (const rId of rIds) {
            const mediaPath = relsMap[rId];
            const dataUrl = mediaPath ? mediaDataUrls[mediaPath] : '';
            if (dataUrl) {
              if (u) {
                pushSeg(`<img src="${dataUrl}" alt="Hình minh họa" />`, true, false);
              } else {
                pushSeg(`\n<img src="${dataUrl}" alt="Hình minh họa" />\n`, false, true);
              }
            }
          }
        } else if (cTag === 'oMath' || cTag === 'oMathPara') {
          const { text, underlined } = formatOmmlAsLatex(cEl, styleUnderlineMap);
          if (text) pushSeg(text, u || underlined);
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

    for (let i = 0; i < el.childNodes.length; i += 1) {
      walkNode(el.childNodes[i], inheritedUnderline);
    }
  };

  walkNode(pEl, pDefaultU);

  // Build output ensuring [[U]]...[[/U]] NEVER crosses \t, \n, or <img>
  let output = '';
  let inU = false;

  const closeU = () => {
    if (inU) {
      output += U_END;
      inU = false;
    }
  };

  for (const seg of segments) {
    if (seg.isBreak) {
      closeU();
      output += seg.text;
      continue;
    }

    const isWhitespaceOnly = seg.text.replace(/\u00A0/g, ' ').trim().length === 0;
    const isImageOnly = /^(\s*<img\b[^>]*>\s*)+$/i.test(seg.text);

    if (isImageOnly) {
      if (seg.underlined) {
        if (!inU) {
          output += U_START;
          inU = true;
        }
        output += seg.text;
      } else {
        closeU();
        output += seg.text;
      }
      continue;
    }

    if (isWhitespaceOnly) {
      // Never start underline on whitespace; close if segment itself isn't underlined
      if (!seg.underlined) {
        closeU();
      }
      output += seg.text;
      continue;
    }

    if (seg.underlined) {
      if (!inU) {
        output += U_START;
        inU = true;
      }
      output += seg.text;
    } else {
      closeU();
      output += seg.text;
    }
  }

  closeU();

  return output;
}

function escapeCellHtml(text: string): string {
  return text.replace(/</g, (m, offset, full) => {
    const slice = full.slice(offset);
    if (/^<img\b/i.test(slice)) return m;
    return '&lt;';
  });
}

function extractTableCellsMarked(
  tblEl: Element,
  relsMap: Record<string, string>,
  mediaDataUrls: Record<string, string>,
  styleUnderlineMap: Record<string, boolean>
): { cells: string[]; html: string } {
  const rows = findDirectChildren(tblEl, 'tr');
  if (rows.length === 0) return { cells: [], html: '' };

  const allCellTexts: string[] = [];
  const rowsHtml: string[] = [];

  for (const tr of rows) {
    const tcs = findDirectChildren(tr, 'tc');
    const cellsHtml: string[] = [];

    for (const tc of tcs) {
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
          const text = extractParagraphMarkedText(cEl, relsMap, mediaDataUrls, styleUnderlineMap).trim();
          if (text) cellLines.push(text);
        }
      }

      const joinedMarked = cellLines.join(' ').trim();
      if (joinedMarked) allCellTexts.push(joinedMarked);

      const escapedLines = cellLines.map((l) => escapeCellHtml(stripUnderlineMarkers(l)));
      const spanAttr = colspan > 1 ? ` colspan="${colspan}"` : '';
      cellsHtml.push(`<td${spanAttr}>${escapedLines.join('<br />')}</td>`);
    }

    if (cellsHtml.length > 0) {
      rowsHtml.push(`<tr>${cellsHtml.join('')}</tr>`);
    }
  }

  return {
    cells: allCellTexts,
    html: rowsHtml.length > 0 ? `<table><tbody>${rowsHtml.join('')}</tbody></table>` : '',
  };
}

/**
 * Detect whether a Word table is actually a borderless layout grid holding
 * Part I options (A., B., C., D.) or Part II statements (a), b), c), d)).
 */
function isOptionLayoutTable(cellsMarked: string[], section: SectionKey): boolean {
  if (cellsMarked.length < 2 || cellsMarked.length > 8) return false;
  const plains = cellsMarked.map((c) => stripUnderlineMarkers(c).trim());

  if (section === 'part1') {
    const hits = plains.filter((p) => /^[A-D]\s*[\.\)]/.test(p)).length;
    return hits >= 2;
  }
  if (section === 'part2') {
    const hits = plains.filter((p) => /^[a-dA-D]\s*[\)\.]/.test(p)).length;
    return hits >= 2;
  }
  return false;
}

export interface BlockItem {
  type: 'line' | 'table';
  marked: string;
  plain: string;
  tableCellsMarked?: string[];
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
  if (upper.length > 160) return null;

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
 * Split a line containing 1, 2, or 4 options (A., B., C., D. or A), B), C), D)).
 * Tolerates [[U]] / [[/U]] placed around the letter, around the letter+dot,
 * or immediately before the next option marker.
 */
function parsePart1OptionSegments(markedLine: string): Array<{
  key: OptionKey;
  rawPrefix: string;
  rawBody: string;
  startIndex: number;
}> {
  // Normalize non-breaking spaces to regular spaces for reliable boundary matching
  const normalized = markedLine.replace(/\u00A0/g, ' ');

  const markerRegex =
    /(?:^|\t|\s{2,}|(?<=\[\[\/U\]\]\s*))((?:\[\[U\]\])?\s*([A-D])\s*(?:\[\[\/U\]\])?\s*[\.\)](?:\[\[\/U\]\])?)/g;

  const matches: Array<{
    start: number;
    end: number;
    key: OptionKey;
    rawPrefix: string;
  }> = [];

  let m: RegExpExecArray | null;
  while ((m = markerRegex.exec(normalized)) !== null) {
    const fullMatch = m[0];
    const prefix = m[1];
    const letter = m[2] as OptionKey;
    const prefixOffset = fullMatch.indexOf(prefix);
    const start = m.index + prefixOffset;

    // Skip accidental duplicate match at same position
    if (matches.length > 0 && matches[matches.length - 1].start === start) continue;

    matches.push({
      start,
      end: m.index + fullMatch.length,
      key: letter,
      rawPrefix: prefix,
    });
  }

  // Fallback: catch any remaining sequential options (B, C, D) separated by a single space
  if (matches.length >= 1) {
    const orderedKeys: OptionKey[] = ['A', 'B', 'C', 'D'];
    const lastKey = matches[matches.length - 1].key;
    const startIdx = orderedKeys.indexOf(lastKey);
    if (startIdx >= 0 && startIdx < orderedKeys.length - 1) {
      let searchFrom = matches[matches.length - 1].end;
      for (let k = startIdx + 1; k < orderedKeys.length; k += 1) {
        const nextKey = orderedKeys[k];
        const nextRe = new RegExp(
          `(?:\\s+|(?<=\\[\\[\\/U\\]\\]))((?:\\[\\[U\\]\\])?\\s*${nextKey}\\s*(?:\\[\\[\\/U\\]\\])?\\s*[\\.\\)](?:\\[\\[\\/U\\]\\])?)`
        );
        const slice = normalized.slice(searchFrom);
        const nm = nextRe.exec(slice);
        if (nm) {
          const p = nm[1];
          const pOff = nm[0].indexOf(p);
          const start = searchFrom + nm.index + pOff;
          matches.push({
            start,
            end: searchFrom + nm.index + nm[0].length,
            key: nextKey,
            rawPrefix: p,
          });
          searchFrom = searchFrom + nm.index + nm[0].length;
        }
      }
    }
  }

  if (matches.length === 0) return [];

  const segments: Array<{
    key: OptionKey;
    rawPrefix: string;
    rawBody: string;
    startIndex: number;
  }> = [];
  for (let i = 0; i < matches.length; i += 1) {
    const cur = matches[i];
    const nextStart = i + 1 < matches.length ? matches[i + 1].start : normalized.length;
    const rawBody = normalized.slice(cur.end, nextStart);
    segments.push({
      key: cur.key,
      rawPrefix: cur.rawPrefix,
      rawBody,
      startIndex: cur.start,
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
  startIndex: number;
}> {
  const normalized = markedLine.replace(/\u00A0/g, ' ');

  const markerRegex =
    /(?:^|\t|\s{2,}|(?<=\[\[\/U\]\]\s*))((?:\[\[U\]\])?\s*([a-dA-D])\s*(?:\[\[\/U\]\])?\s*[\)\.](?:\[\[\/U\]\])?)/g;

  const matches: Array<{
    start: number;
    end: number;
    key: StatementKey;
    rawPrefix: string;
  }> = [];

  let m: RegExpExecArray | null;
  while ((m = markerRegex.exec(normalized)) !== null) {
    const fullMatch = m[0];
    const prefix = m[1];
    const letter = m[2].toLowerCase() as StatementKey;
    const prefixOffset = fullMatch.indexOf(prefix);
    const start = m.index + prefixOffset;

    if (matches.length > 0 && matches[matches.length - 1].start === start) continue;

    matches.push({
      start,
      end: m.index + fullMatch.length,
      key: letter,
      rawPrefix: prefix,
    });
  }

  // Fallback: catch any remaining sequential statements (b, c, d) separated by a single space
  if (matches.length >= 1) {
    const orderedKeys: StatementKey[] = ['a', 'b', 'c', 'd'];
    const lastKey = matches[matches.length - 1].key;
    const startIdx = orderedKeys.indexOf(lastKey);
    if (startIdx >= 0 && startIdx < orderedKeys.length - 1) {
      let searchFrom = matches[matches.length - 1].end;
      for (let k = startIdx + 1; k < orderedKeys.length; k += 1) {
        const nextKey = orderedKeys[k];
        const upperKey = nextKey.toUpperCase();
        const nextRe = new RegExp(
          `(?:\\s+|(?<=\\[\\[\\/U\\]\\]))((?:\\[\\[U\\]\\])?\\s*[${nextKey}${upperKey}]\\s*(?:\\[\\[\\/U\\]\\])?\\s*[\\)\\.](?:\\[\\[\\/U\\]\\])?)`
        );
        const slice = normalized.slice(searchFrom);
        const nm = nextRe.exec(slice);
        if (nm) {
          const p = nm[1];
          const pOff = nm[0].indexOf(p);
          const start = searchFrom + nm.index + pOff;
          matches.push({
            start,
            end: searchFrom + nm.index + nm[0].length,
            key: nextKey,
            rawPrefix: p,
          });
          searchFrom = searchFrom + nm.index + nm[0].length;
        }
      }
    }
  }

  if (matches.length === 0) return [];

  const segments: Array<{
    key: StatementKey;
    rawPrefix: string;
    rawBody: string;
    startIndex: number;
  }> = [];
  for (let i = 0; i < matches.length; i += 1) {
    const cur = matches[i];
    const nextStart = i + 1 < matches.length ? matches[i + 1].start : normalized.length;
    const rawBody = normalized.slice(cur.end, nextStart);
    segments.push({
      key: cur.key,
      rawPrefix: cur.rawPrefix,
      rawBody,
      startIndex: cur.start,
    });
  }

  return segments;
}

/**
 * Expand table blocks that act as layout grids for options/statements into individual lines.
 */
function expandBlocksForSection(blocks: BlockItem[], section: SectionKey): BlockItem[] {
  const out: BlockItem[] = [];
  for (const b of blocks) {
    if (
      b.type === 'table' &&
      b.tableCellsMarked &&
      isOptionLayoutTable(b.tableCellsMarked, section)
    ) {
      for (const cellMarked of b.tableCellsMarked) {
        out.push({
          type: 'line',
          marked: cellMarked,
          plain: stripUnderlineMarkers(cellMarked),
        });
      }
    } else {
      out.push(b);
    }
  }
  return out;
}

function parsePart1Question(rawBlocks: BlockItem[], number: number): Part1Question {
  const blocks = expandBlocksForSection(rawBlocks, 'part1');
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
    const firstKey = segs[0]?.key;
    const looksLikeOptionStart =
      segs.length > 0 &&
      (currentOptKey !== null || firstKey === 'A' || segs.length >= 2);

    if (looksLikeOptionStart) {
      // Capture any stem text strictly before the first option marker
      if (currentOptKey === null && segs[0].startIndex > 0) {
        const prefixStem = cleanSpaces(
          stripUnderlineMarkers(block.marked.replace(/\u00A0/g, ' ').slice(0, segs[0].startIndex))
        );
        if (prefixStem) stemParts.push(prefixStem);
      }

      for (const seg of segs) {
        // Also catch the case where [[U]] opened right before the letter and closed after the text
        const combined = `${seg.rawPrefix}${seg.rawBody}`;
        const isUnderlined = hasUnderlineMarker(combined);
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

function parsePart2Question(rawBlocks: BlockItem[], number: number): Part2Question {
  const blocks = expandBlocksForSection(rawBlocks, 'part2');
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
      if (currentKey === null && segs[0].startIndex > 0) {
        const prefixStem = cleanSpaces(
          stripUnderlineMarkers(block.marked.replace(/\u00A0/g, ' ').slice(0, segs[0].startIndex))
        );
        if (prefixStem) stemParts.push(prefixStem);
      }

      for (const seg of segs) {
        const combined = `${seg.rawPrefix}${seg.rawBody}`;
        // Underlined = ĐÚNG (true), Not underlined = SAI (false)
        const isCorrect = hasUnderlineMarker(combined);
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

/**
 * Clean extracted short answer string from Part III:
 * removes [[U]]/[[/U]], outer $...$, leading punctuation (":" or "."), and trailing stray sentence period.
 */
function cleanShortAnswerValue(raw: string): string {
  let val = stripUnderlineMarkers(raw).trim();
  // Strip extra leading separator punctuation (: or =, or a dash/dot followed by space),
  // while PRESERVING negative signs (-5, -1,5) and leading decimal points (.5).
  val = val.replace(/^[:=\s]+/, '').trim();
  val = val.replace(/^[\.\-–]\s+/, '').trim();
  val = val.replace(/^\$+|\$+$/g, '').trim();
  // Normalize unicode minus / en-dash to ASCII hyphen-minus
  val = val.replace(/[−–]/g, '-');
  // Remove trailing punctuation like ";", ":", or lone period (preserve decimals like 1.4 or 0.25)
  val = val.replace(/[;:]+$/, '').trim();
  if (val.endsWith('.') && !/\d\.$/.test(val.replace(/\.$/, ''))) {
    val = val.slice(0, -1).trim();
  }
  return val;
}

function parsePart3Question(blocks: BlockItem[], number: number): Part3Question {
  const stemParts: string[] = [];
  let correctAnswer = '';
  let waitingNextLineAnswer = false;

  for (const block of blocks) {
    if (block.type === 'table') {
      stemParts.push(stripUnderlineMarkers(block.marked));
      continue;
    }

    const plainLine = stripUnderlineMarkers(block.marked).replace(/\u00A0/g, ' ');

    if (waitingNextLineAnswer) {
      const nextVal = cleanShortAnswerValue(plainLine);
      if (nextVal) {
        correctAnswer = nextVal;
        waitingNextLineAnswer = false;
        continue;
      }
    }

    // Match "Đáp án: ...", "Đáp án. ...", "Đáp án - ...", "Đáp án = ..." OR line starting with "Đáp án ..."
    const ansWithPunctRegex = /Đáp\s*án\s*[:\.\-–=]\s*(.*)/i;
    const ansStartRegex = /^\s*Đáp\s*án\s+(.+)/i;
    const ansOnlyRegex = /^\s*Đáp\s*án\s*[:\.\-–=]?\s*$/i;

    const matchPunct = plainLine.match(ansWithPunctRegex);
    if (matchPunct) {
      const extracted = cleanShortAnswerValue(matchPunct[1]);
      if (extracted) {
        correctAnswer = extracted;
      } else {
        waitingNextLineAnswer = true;
      }
      const before = plainLine.slice(0, matchPunct.index).trim();
      if (before) stemParts.push(cleanSpaces(before));
      continue;
    }

    if (ansOnlyRegex.test(plainLine)) {
      waitingNextLineAnswer = true;
      continue;
    }

    const matchStart = plainLine.match(ansStartRegex);
    if (matchStart) {
      const extracted = cleanShortAnswerValue(matchStart[1]);
      if (extracted) {
        correctAnswer = extracted;
      }
      continue;
    }

    const cleaned = cleanSpaces(plainLine);
    if (cleaned) stemParts.push(cleaned);
  }

  const content = stripUnderlineMarkers(stemParts.join('\n')).trim();
  const warning = !correctAnswer;
  const warningReason = warning ? 'Chưa tìm thấy đáp án sau chữ "Đáp án:" hoặc "Đáp án."' : '';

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

  let currentSection: SectionKey = 'part1';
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
    bankConfig:
      options.mode === 'bank' && options.bankConfig ? { ...options.bankConfig } : undefined,
    part1,
    part2,
    part3,
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  };
}

export function parseExamBlocksFromList(
  defaultName: string,
  allBlocks: BlockItem[],
  options: ParseDocxOptions,
  imageCount = 0
): ParseDocxResult {
  const warnings: string[] = [];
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
    throw new Error('Không đọc được nội dung câu hỏi nào từ file.');
  }

  const parsedExams = examGroups
    .map((g) => parseExamBlocks(g.name, g.blocks, options))
    .filter((ex) => ex.part1.length > 0 || ex.part2.length > 0 || ex.part3.length > 0);

  if (parsedExams.length === 0) {
    throw new Error(
      'Không tìm thấy câu hỏi nào bắt đầu bằng "Câu 1.", "Câu 2."... Vui lòng kiểm tra định dạng file.'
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

  const [{ relsMap, mediaDataUrls, imageCount }, styleUnderlineMap] = await Promise.all([
    buildMediaMap(zip),
    buildStyleUnderlineMap(zip),
  ]);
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
      const markedParagraph = extractParagraphMarkedText(
        el,
        relsMap,
        mediaDataUrls,
        styleUnderlineMap
      );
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
      const { cells, html } = extractTableCellsMarked(
        el,
        relsMap,
        mediaDataUrls,
        styleUnderlineMap
      );
      if (html) {
        allBlocks.push({
          type: 'table',
          marked: html,
          plain: '[Bảng số liệu]',
          tableCellsMarked: cells,
        });
      }
    }
  }

  const defaultName = file.name.replace(/\.docx$/i, '').trim() || 'Đề thi mới';
  return parseExamBlocksFromList(defaultName, allBlocks, options, imageCount);
}
