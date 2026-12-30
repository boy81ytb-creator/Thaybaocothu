import { useEffect, useMemo, useState } from 'react';
import katex from 'katex';
import { X } from 'lucide-react';

interface MathTextProps {
  content: string;
  className?: string;
  inline?: boolean;
}

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function renderLatex(tex: string, displayMode: boolean): string {
  try {
    return katex.renderToString(tex.trim(), {
      displayMode,
      throwOnError: false,
      strict: 'ignore',
      trust: false,
      output: 'htmlAndMathml',
    });
  } catch {
    return `<span class="font-mono text-rose-700">${escapeHtml(tex)}</span>`;
  }
}

/**
 * Strip dangerous tags/attributes while keeping safe formatting tags, <table>, and <img>.
 */
function sanitizeDangerousAttributes(tag: string): string {
  return tag
    .replace(/\son[a-z]+\s*=\s*("[^"]*"|'[^']*'|[^\s>]+)/gi, '')
    .replace(/(href|src)\s*=\s*["']\s*javascript:[^"']*["']/gi, '$1=""');
}

/**
 * Render LaTeX ($...$ and $$...$$) inside a text chunk while keeping safe inline tags.
 */
function renderMathAndInlineHtml(source: string, inlineMode: boolean): string {
  if (!source) return '';

  const tokenRegex =
    /(\$\$[\s\S]*?\$\$|\$(?!\$)(?:\\.|[^$\\])+\$|<img\b[^>]*>|<\/?(?:thead|tbody|tfoot|tr|th|td|br|strong|b|em|i|sub|sup|u|p|div|span)\b[^>]*>)/gi;

  const parts: string[] = [];
  let lastIndex = 0;
  let match: RegExpExecArray | null;

  while ((match = tokenRegex.exec(source)) !== null) {
    if (match.index > lastIndex) {
      const plain = source.slice(lastIndex, match.index);
      const escaped = escapeHtml(plain);
      parts.push(inlineMode ? escaped.replace(/\n/g, ' ') : escaped.replace(/\n/g, '<br />'));
    }

    const token = match[0];

    if (token.startsWith('$$') && token.endsWith('$$') && token.length >= 4) {
      parts.push(renderLatex(token.slice(2, -2), !inlineMode));
    } else if (token.startsWith('$') && token.endsWith('$') && token.length >= 2) {
      parts.push(renderLatex(token.slice(1, -1), false));
    } else if (/^<img\b/i.test(token)) {
      let safeImg = sanitizeDangerousAttributes(token);
      if (!/referrerpolicy\s*=/i.test(safeImg)) {
        safeImg = safeImg.replace(/\/?>$/, ' referrerPolicy="no-referrer" />');
      }
      if (!/\balt\s*=/i.test(safeImg)) {
        safeImg = safeImg.replace(/\/?>$/, ' alt="Hình minh họa" />');
      }
      if (!/data-zoomable=/i.test(safeImg)) {
        safeImg = safeImg.replace(/\/?>$/, ' data-zoomable="true" title="Bấm để phóng to" />');
      }
      parts.push(safeImg);
    } else {
      parts.push(sanitizeDangerousAttributes(token));
    }

    lastIndex = match.index + token.length;
  }

  if (lastIndex < source.length) {
    const plain = source.slice(lastIndex);
    const escaped = escapeHtml(plain);
    parts.push(inlineMode ? escaped.replace(/\n/g, ' ') : escaped.replace(/\n/g, '<br />'));
  }

  return parts.join('');
}

/**
 * Safely parse and render an HTML <table> block, running KaTeX for every $...$
 * inside each <th> / <td> cell so math intervals like $[160; 163)$ and $n = 36$
 * render crisply without breaking table structure.
 */
function renderSafeTableHtml(tableHtml: string): string {
  const cleanTable = tableHtml
    .replace(/<script[\s\S]*?<\/script>/gi, '')
    .replace(/<style[\s\S]*?<\/style>/gi, '')
    .replace(/<iframe[\s\S]*?<\/iframe>/gi, '');

  const cellRendered = cleanTable.replace(
    /(<(th|td)\b[^>]*>)([\s\S]*?)(<\/\2>)/gi,
    (_full, openTag: string, _tagName: string, inner: string, closeTag: string) => {
      const safeOpen = sanitizeDangerousAttributes(openTag);
      const renderedInner = renderMathAndInlineHtml(inner, false);
      return `${safeOpen}${renderedInner}${closeTag}`;
    }
  );

  const safeTable = sanitizeDangerousAttributes(cellRendered);
  return `<div class="math-table-wrap">${safeTable}</div>`;
}

/**
 * Top-level mixer: splits out <table>...</table> blocks FIRST so neither escaping
 * nor KaTeX can break table structure, then renders math inside cells & surrounding text.
 */
function renderMixedContent(source: string, inlineMode: boolean): string {
  if (!source) return '';

  const cleaned = source
    .replace(/\[\[U\]\]|\[\[\/U\]\]/g, '')
    .replace(/<script[\s\S]*?<\/script>/gi, '')
    .replace(/<style[\s\S]*?<\/style>/gi, '')
    .replace(/<iframe[\s\S]*?<\/iframe>/gi, '');

  const tableRegex = /<table\b[\s\S]*?<\/table>/gi;
  const parts: string[] = [];
  let lastIndex = 0;
  let match: RegExpExecArray | null;

  while ((match = tableRegex.exec(cleaned)) !== null) {
    if (match.index > lastIndex) {
      parts.push(renderMathAndInlineHtml(cleaned.slice(lastIndex, match.index), inlineMode));
    }
    parts.push(renderSafeTableHtml(match[0]));
    lastIndex = match.index + match[0].length;
  }

  if (lastIndex < cleaned.length) {
    parts.push(renderMathAndInlineHtml(cleaned.slice(lastIndex), inlineMode));
  }

  return parts.join('');
}

export function MathText({ content, className = '', inline = false }: MathTextProps) {
  const html = useMemo(() => renderMixedContent(content || '', inline), [content, inline]);
  const [zoomedSrc, setZoomedSrc] = useState<string | null>(null);

  useEffect(() => {
    if (!zoomedSrc) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setZoomedSrc(null);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [zoomedSrc]);

  const handleClick = (e: React.MouseEvent<HTMLElement>) => {
    const target = e.target as HTMLElement | null;
    if (target && target.tagName === 'IMG') {
      const src = (target as HTMLImageElement).getAttribute('src');
      if (src) {
        e.stopPropagation();
        setZoomedSrc(src);
      }
    }
  };

  return (
    <>
      {inline ? (
        <span
          className={`math-content ${className}`}
          onClick={handleClick}
          dangerouslySetInnerHTML={{ __html: html }}
        />
      ) : (
        <div
          className={`math-content ${className}`}
          onClick={handleClick}
          dangerouslySetInnerHTML={{ __html: html }}
        />
      )}

      {zoomedSrc && (
        <div
          className="fixed inset-0 z-[100] bg-slate-950/85 backdrop-blur-xs flex items-center justify-center p-4"
          onClick={() => setZoomedSrc(null)}
          role="dialog"
          aria-modal="true"
          aria-label="Xem ảnh phóng to"
        >
          <button
            type="button"
            onClick={() => setZoomedSrc(null)}
            aria-label="Đóng xem ảnh"
            className="absolute top-4 right-4 w-10 h-10 rounded-full bg-white/15 hover:bg-white/25 text-white flex items-center justify-center"
          >
            <X className="w-5 h-5" />
          </button>
          <img
            src={zoomedSrc}
            alt="Ảnh phóng to"
            referrerPolicy="no-referrer"
            onClick={(e) => e.stopPropagation()}
            className="max-w-[94vw] max-h-[88vh] object-contain rounded-xl bg-white p-2 shadow-2xl"
          />
        </div>
      )}
    </>
  );
}
