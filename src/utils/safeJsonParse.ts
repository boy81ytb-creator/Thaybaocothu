const LATEX_B_CMDS = new Set([
  'bar',
  'beta',
  'begin',
  'big',
  'Big',
  'bigg',
  'Bigg',
  'bigcap',
  'bigcup',
  'bigoplus',
  'bigotimes',
  'bigsqcup',
  'biguplus',
  'bigvee',
  'bigwedge',
  'binom',
  'bmod',
  'bold',
  'boldsymbol',
  'bot',
  'bowtie',
  'boxdot',
  'boxed',
  'breve',
  'bullet',
]);

const LATEX_F_CMDS = new Set([
  'frac',
  'dfrac',
  'tfrac',
  'cfrac',
  'forall',
  'flat',
  'frown',
  'fbox',
]);

const LATEX_N_CMDS = new Set([
  'ne',
  'neq',
  'neg',
  'notin',
  'not',
  'ni',
  'nu',
  'nabla',
  'natural',
  'ncong',
  'nearrow',
  'nexists',
  'ngeq',
  'ngtr',
  'nleq',
  'nless',
  'nmid',
  'nparallel',
  'nprec',
  'nshortmid',
  'nshortparallel',
  'nsim',
  'nsubseteq',
  'nsucc',
  'nsupseteq',
  'ntriangleleft',
  'ntriangleright',
  'nvdash',
  'nwarrow',
]);

const LATEX_R_CMDS = new Set([
  'rho',
  'right',
  'rightarrow',
  'Rightarrow',
  'rceil',
  'rfloor',
  'rangle',
  'rbrace',
  'rbrack',
  'rm',
  'mathrm',
  'mathbb',
  'mathcal',
  'mathfrak',
  'mathbf',
  'mathit',
  'mathsf',
  'mathtt',
  'rightarrowtail',
  'rightharpoonup',
  'rightharpoondown',
  'rightleftharpoons',
  'rightsquigarrow',
  'rule',
  'rvert',
  'rVert',
]);

const LATEX_T_CMDS = new Set([
  'tan',
  'tanh',
  'tau',
  'tag',
  'text',
  'textbf',
  'textit',
  'textrm',
  'textsf',
  'texttt',
  'tfrac',
  'theta',
  'Theta',
  'tilde',
  'times',
  'to',
  'top',
  'triangle',
  'triangledown',
  'triangleleft',
  'trianglelefteq',
  'triangleright',
  'trianglerighteq',
  'twoheadrightarrow',
  'twoheadleftarrow',
]);

function isKnownLatexCommandAfterEscape(escapeChar: string, rest: string): boolean {
  const m = /^([a-zA-Z]+)/.exec(rest);
  if (!m) return false;
  const word = m[1];
  switch (escapeChar) {
    case 'b':
      return LATEX_B_CMDS.has(word);
    case 'f':
      return LATEX_F_CMDS.has(word);
    case 'n':
      return LATEX_N_CMDS.has(word);
    case 'r':
      return LATEX_R_CMDS.has(word);
    case 't':
      return LATEX_T_CMDS.has(word);
    default:
      return false;
  }
}

/**
 * Repair invalid JSON escape sequences and single-escaped LaTeX commands
 * (e.g. \overline, \omega, \frac, \text, \right, \beta, \neq, \sqrt, \underline)
 * while keeping genuine JSON escapes (\\, \", \n, \t, \r, \uXXXX) intact.
 */
export function repairLatexInJsonString(input: string): string {
  let out = '';
  let inString = false;

  for (let i = 0; i < input.length; i += 1) {
    const ch = input[i];

    if (!inString) {
      if (ch === '"') {
        inString = true;
        out += ch;
      } else {
        out += ch;
      }
      continue;
    }

    // Inside a JSON string literal
    if (ch === '"') {
      inString = false;
      out += ch;
      continue;
    }

    if (ch === '\n') {
      out += '\\n';
      continue;
    }
    if (ch === '\r') {
      out += '\\r';
      continue;
    }
    if (ch === '\t') {
      out += '\\t';
      continue;
    }

    if (ch === '\\') {
      const next = input[i + 1];
      if (next === undefined) {
        out += '\\\\';
        continue;
      }

      // Already escaped backslash (e.g. \\overline, \\frac, \\\\) -> leave intact
      if (next === '\\') {
        out += '\\\\';
        i += 1;
        continue;
      }

      // Valid quote or slash escape
      if (next === '"' || next === '/') {
        out += '\\' + next;
        i += 1;
        continue;
      }

      // Valid \uXXXX unicode escape (otherwise e.g. \underline / \upsilon -> double escape!)
      if (next === 'u' && /^[0-9a-fA-F]{4}$/.test(input.slice(i + 2, i + 6))) {
        out += input.slice(i, i + 6);
        i += 5;
        continue;
      }

      // Valid JSON escape letter that might actually start a LaTeX command (e.g. \frac, \text, \right, \beta, \neq)
      if (next === 'b' || next === 'f' || next === 'n' || next === 'r' || next === 't') {
        const rest = input.slice(i + 1);
        if (isKnownLatexCommandAfterEscape(next, rest)) {
          out += '\\\\' + next;
          i += 1;
          continue;
        }
        out += '\\' + next;
        i += 1;
        continue;
      }

      // Any other escape (\o, \s, \i, \l, \c, \p, \a, \v, \d, \g, \m, \e, \{, \}, \,, \;, \!, \u..., etc.)
      // is invalid in JSON -> double-escape it so LaTeX survives intact!
      out += '\\\\' + next;
      i += 1;
      continue;
    }

    out += ch;
  }

  // Strip trailing commas before } or ] outside strings
  return removeTrailingCommas(out);
}

function removeTrailingCommas(input: string): string {
  let out = '';
  let inString = false;

  for (let i = 0; i < input.length; i += 1) {
    const ch = input[i];
    if (inString) {
      out += ch;
      if (ch === '\\' && i + 1 < input.length) {
        out += input[i + 1];
        i += 1;
      } else if (ch === '"') {
        inString = false;
      }
      continue;
    }

    if (ch === '"') {
      inString = true;
      out += ch;
      continue;
    }

    if (ch === ',') {
      let j = i + 1;
      while (j < input.length && /\s/.test(input[j])) j += 1;
      if (input[j] === '}' || input[j] === ']') {
        continue;
      }
    }

    out += ch;
  }

  return out;
}

function extractJsonCandidate(raw: string): string {
  const trimmed = raw.trim();
  const fenced = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i);
  if (fenced) return fenced[1].trim();

  const firstBrace = trimmed.indexOf('{');
  const lastBrace = trimmed.lastIndexOf('}');
  if (firstBrace >= 0 && lastBrace > firstBrace) {
    return trimmed.slice(firstBrace, lastBrace + 1);
  }
  return trimmed;
}

/**
 * Parse JSON returned by Gemini safely, automatically repairing single-escaped
 * LaTeX math commands (like \overline, \omega, \frac, \text, \right, \sqrt, \neq).
 */
export function parseGeminiJson<T = unknown>(raw: string | undefined): T {
  if (!raw || !raw.trim()) {
    throw new Error('Mô hình AI không trả về dữ liệu.');
  }

  const candidate = extractJsonCandidate(raw);
  const repaired = repairLatexInJsonString(candidate);

  try {
    return JSON.parse(repaired) as T;
  } catch (repairedErr) {
    // Fallback: try raw candidate directly just in case
    try {
      return JSON.parse(candidate) as T;
    } catch {
      throw repairedErr instanceof Error
        ? repairedErr
        : new Error('Không thể đọc dữ liệu JSON từ mô hình AI.');
    }
  }
}
