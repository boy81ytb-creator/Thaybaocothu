import { useMemo } from 'react';
import katex from 'katex';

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
 * Strip stray underline markers that might leak from raw imported content
 * and sanitize dangerous tags/attributes while keeping <table>, <img>, <b>, <i>, <sub>, <sup>, <br>.
 */
function sanitizeHtmlFragment(raw: string): string {
  let clean = raw
    .replace(/\[\[U\]\]|\[\[\/U\]\]/g, '')
    .replace(/<script[\s\S]*?<\/script>/gi, '')
    .replace(/<style[\s\S]*?<\/style>/gi, '')
    .replace(/<iframe[\s\S]*?<\/iframe>/gi, '')
    .replace(/\son[a-z]+\s*=\s*("[^"]*"|'[^']*'|[^\s>]+)/gi, '')
    .replace(/(href|src)\s*=\s*["']\s*javascript:[^"']*["']/gi, '$1=""');

  // Wrap <table> elements in a scrollable container for mobile friendliness
  clean = clean.replace(/<table([\s\S]*?)<\/table>/gi, (match) => {
    return `<div class="math-table-wrap">${match}</div>`;
  });

  return clean;
}

/**
 * Split text into HTML segments and LaTeX math segments ($...$ and $$...$$).
 * Preserves HTML tags such as <table> and <img> and renders math inside table cells too.
 */
function renderMixedContent(source: string, inlineMode: boolean): string {
  if (!source) return '';

  const cleaned = source.replace(/\[\[U\]\]|\[\[\/U\]\]/g, '');

  // Tokenize $$...$$, $...$, <table>...</table>, and <img .../>
  // Process in a single pass to prevent nested replacements breaking attributes (e.g. data URLs).
  const tokenRegex =
    /(\$\$[\s\S]*?\$\$|\$(?!\$)(?:\\.|[^$\\])+\$|<img\b[^>]*>|<\/?(?:table|thead|tbody|tfoot|tr|th|td|br|strong|b|em|i|sub|sup|u|p|div)\b[^>]*>)/gi;

  const parts: string[] = [];
  let lastIndex = 0;
  let match: RegExpExecArray | null;

  while ((match = tokenRegex.exec(cleaned)) !== null) {
    if (match.index > lastIndex) {
      const plain = cleaned.slice(lastIndex, match.index);
      const escaped = escapeHtml(plain);
      parts.push(inlineMode ? escaped.replace(/\n/g, ' ') : escaped.replace(/\n/g, '<br />'));
    }

    const token = match[0];

    if (token.startsWith('$$') && token.endsWith('$$') && token.length >= 4) {
      parts.push(renderLatex(token.slice(2, -2), !inlineMode));
    } else if (token.startsWith('$') && token.endsWith('$') && token.length >= 2) {
      parts.push(renderLatex(token.slice(1, -1), false));
    } else if (/^<img\b/i.test(token)) {
      // Ensure safe img rendering with referrerPolicy
      const hasReferrer = /referrerpolicy\s*=/i.test(token);
      const hasAlt = /\balt\s*=/i.test(token);
      let safeImg = token.replace(/\son[a-z]+\s*=\s*("[^"]*"|'[^']*'|[^\s>]+)/gi, '');
      safeImg = safeImg.replace(/src\s*=\s*["']\s*javascript:[^"']*["']/gi, 'src=""');
      if (!hasReferrer) {
        safeImg = safeImg.replace(/\/?>$/, ' referrerPolicy="no-referrer" />');
      }
      if (!hasAlt) {
        safeImg = safeImg.replace(/\/?>$/, ' alt="Hình minh họa" />');
      }
      parts.push(safeImg);
    } else {
      // Allowed structural HTML tags (table, tr, td, br, etc.)
      parts.push(token.replace(/\son[a-z]+\s*=\s*("[^"]*"|'[^']*'|[^\s>]+)/gi, ''));
    }

    lastIndex = match.index + token.length;
  }

  if (lastIndex < cleaned.length) {
    const plain = cleaned.slice(lastIndex);
    const escaped = escapeHtml(plain);
    parts.push(inlineMode ? escaped.replace(/\n/g, ' ') : escaped.replace(/\n/g, '<br />'));
  }

  return sanitizeHtmlFragment(parts.join(''));
}

export function MathText({ content, className = '', inline = false }: MathTextProps) {
  const html = useMemo(() => renderMixedContent(content || '', inline), [content, inline]);

  if (inline) {
    return (
      <span
        className={`math-content ${className}`}
        dangerouslySetInnerHTML={{ __html: html }}
      />
    );
  }

  return (
    <div
      className={`math-content ${className}`}
      dangerouslySetInnerHTML={{ __html: html }}
    />
  );
}
