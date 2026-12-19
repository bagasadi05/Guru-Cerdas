import React, { useMemo } from 'react';

export interface MathSegment {
  type: 'text' | 'inline' | 'display';
  content: string;
}

export interface CbtMathTextProps {
  text?: string | null;
  className?: string;
}

const LATEX_SYMBOLS: Record<string, string> = {
  times: '×',
  div: '÷',
  pm: '±',
  mp: '∓',
  leq: '≤',
  le: '≤',
  geq: '≥',
  ge: '≥',
  neq: '≠',
  ne: '≠',
  approx: '≈',
  equiv: '≡',
  pi: 'π',
  alpha: 'α',
  beta: 'β',
  gamma: 'γ',
  theta: 'θ',
  Delta: 'Δ',
  Sigma: 'Σ',
  Omega: 'Ω',
  infty: '∞',
  degree: '°',
  circ: '°',
  cdot: '·',
  rightarrow: '→',
  leftarrow: '←',
  Rightarrow: '⇒',
  sum: '∑',
  int: '∫',
  angle: '∠',
  triangle: '△',
  perp: '⊥',
  parallel: '∥',
  quad: '\u2001',
  qquad: '\u2001\u2001',
};

function isWhitespace(ch: string | undefined): boolean {
  return ch !== undefined && /\s/.test(ch);
}

function isDigit(ch: string | undefined): boolean {
  return ch !== undefined && /[0-9]/.test(ch);
}

function isLetter(ch: string | undefined): boolean {
  return ch !== undefined && /[A-Za-z]/.test(ch);
}

/**
 * Pure tokenizer splitting text into plain text, inline math ($...$),
 * and display math ($$...$$) segments while preserving literal currency
 * strings such as "Rp 50.000", "$5", or "Harga $5 dan $10".
 */
// eslint-disable-next-line react-refresh/only-export-components
export function tokenizeMathSegments(input: string): MathSegment[] {
  if (!input) return [];

  const segments: MathSegment[] = [];
  let textBuf = '';
  let i = 0;
  const len = input.length;

  const flushText = () => {
    if (textBuf.length > 0) {
      segments.push({ type: 'text', content: textBuf });
      textBuf = '';
    }
  };

  while (i < len) {
    // Handle escaped dollar sign: \$ -> literal $
    if (input[i] === '\\' && input[i + 1] === '$') {
      textBuf += '$';
      i += 2;
      continue;
    }

    // Handle display math: $$...$$
    if (input[i] === '$' && input[i + 1] === '$') {
      let closeIdx = -1;
      for (let j = i + 2; j < len - 1; j++) {
        if (input[j] === '\\' && input[j + 1] === '$') {
          j++;
          continue;
        }
        if (input[j] === '$' && input[j + 1] === '$') {
          closeIdx = j;
          break;
        }
      }

      if (closeIdx !== -1) {
        const inner = input.slice(i + 2, closeIdx);
        if (inner.trim().length > 0) {
          flushText();
          segments.push({ type: 'display', content: inner.trim() });
          i = closeIdx + 2;
          continue;
        }
      }
      // Unclosed or empty $$ -> treat as literal text
      textBuf += '$$';
      i += 2;
      continue;
    }

    // Handle inline math: $...$
    if (input[i] === '$') {
      const nextChar = input[i + 1];
      // Opening $ cannot be followed by whitespace, another $, or end-of-string
      if (nextChar && !isWhitespace(nextChar) && nextChar !== '$') {
        let closeIdx = -1;
        for (let j = i + 1; j < len; j++) {
          const ch = input[j];
          if (ch === '\n' || ch === '\r') {
            break;
          }
          if (ch === '\\' && j + 1 < len) {
            j++;
            continue;
          }
          if (ch === '$') {
            const prevChar = input[j - 1];
            const afterChar = input[j + 1];
            // Closing $ cannot be preceded by whitespace, cannot be followed by a digit (currency),
            // and cannot be part of $$
            if (!isWhitespace(prevChar) && !isDigit(afterChar) && afterChar !== '$') {
              closeIdx = j;
              break;
            }
          }
        }

        if (closeIdx !== -1) {
          const inner = input.slice(i + 1, closeIdx);
          if (inner.length > 0) {
            flushText();
            segments.push({ type: 'inline', content: inner });
            i = closeIdx + 1;
            continue;
          }
        }
      }

      textBuf += '$';
      i += 1;
      continue;
    }

    textBuf += input[i];
    i += 1;
  }

  flushText();
  return segments;
}

interface ParseResult {
  nodes: React.ReactNode[];
  nextIndex: number;
}

function readBracedGroup(expr: string, start: number): { content: string; nextIndex: number } | null {
  let idx = start;
  while (idx < expr.length && expr[idx] === ' ') idx++;
  if (expr[idx] !== '{') return null;

  let depth = 0;
  let i = idx;
  while (i < expr.length) {
    if (expr[i] === '\\' && i + 1 < expr.length) {
      i += 2;
      continue;
    }
    if (expr[i] === '{') depth++;
    else if (expr[i] === '}') {
      depth--;
      if (depth === 0) {
        return {
          content: expr.slice(idx + 1, i),
          nextIndex: i + 1,
        };
      }
    }
    i++;
  }

  // Unclosed brace fallback: consume rest
  return {
    content: expr.slice(idx + 1),
    nextIndex: expr.length,
  };
}

function readBracketGroup(expr: string, start: number): { content: string; nextIndex: number } | null {
  let idx = start;
  while (idx < expr.length && expr[idx] === ' ') idx++;
  if (expr[idx] !== '[') return null;

  let depth = 0;
  let i = idx;
  while (i < expr.length) {
    if (expr[i] === '\\' && i + 1 < expr.length) {
      i += 2;
      continue;
    }
    if (expr[i] === '[') depth++;
    else if (expr[i] === ']') {
      depth--;
      if (depth === 0) {
        return {
          content: expr.slice(idx + 1, i),
          nextIndex: i + 1,
        };
      }
    }
    i++;
  }
  return null;
}

function readScriptAtom(expr: string, start: number): { content: string; nextIndex: number } {
  if (start >= expr.length) return { content: '', nextIndex: start };
  if (expr[start] === '{') {
    const group = readBracedGroup(expr, start);
    if (group) return group;
  }
  if (expr[start] === '\\') {
    let end = start + 1;
    while (end < expr.length && isLetter(expr[end])) end++;
    if (end === start + 1 && end < expr.length) end++;
    return { content: expr.slice(start, end), nextIndex: end };
  }
  return { content: expr[start], nextIndex: start + 1 };
}

function renderMathExpression(expr: string, keyPrefix: string): React.ReactNode[] {
  const result = parseMathNodes(expr, 0, keyPrefix);
  return result.nodes;
}

function parseMathNodes(expr: string, startIndex: number, keyPrefix: string): ParseResult {
  const nodes: React.ReactNode[] = [];
  let i = startIndex;
  let textBuf = '';
  let nodeCounter = 0;

  const flushText = () => {
    if (textBuf.length > 0) {
      nodes.push(<React.Fragment key={`${keyPrefix}-t-${nodeCounter++}`}>{textBuf}</React.Fragment>);
      textBuf = '';
    }
  };

  while (i < expr.length) {
    const ch = expr[i];

    // LaTeX command
    if (ch === '\\') {
      const next = expr[i + 1];
      if (!next) {
        textBuf += '\\';
        i++;
        continue;
      }

      // Single-char escaped symbols
      if (!isLetter(next)) {
        if (next === ',' || next === ';' || next === ':') {
          textBuf += '\u2009';
        } else if (next === ' ') {
          textBuf += ' ';
        } else if (next === '{' || next === '}' || next === '%' || next === '$') {
          textBuf += next;
        } else {
          textBuf += next;
        }
        i += 2;
        continue;
      }

      let cmdEnd = i + 1;
      while (cmdEnd < expr.length && isLetter(expr[cmdEnd])) {
        cmdEnd++;
      }
      const cmd = expr.slice(i + 1, cmdEnd);

      // Ignore sizing prefixes \left and \right so delimiters render cleanly
      if (cmd === 'left' || cmd === 'right') {
        i = cmdEnd;
        continue;
      }

      // \text{...} or \mathrm{...}
      if (cmd === 'text' || cmd === 'mathrm') {
        const grp = readBracedGroup(expr, cmdEnd);
        if (grp) {
          flushText();
          nodes.push(
            <span key={`${keyPrefix}-txt-${nodeCounter++}`} className="font-sans not-italic">
              {grp.content}
            </span>
          );
          i = grp.nextIndex;
          continue;
        }
      }

      // \frac{num}{den}
      if (cmd === 'frac' || cmd === 'dfrac' || cmd === 'tfrac') {
        const numGroup = readBracedGroup(expr, cmdEnd);
        if (numGroup) {
          const denGroup = readBracedGroup(expr, numGroup.nextIndex);
          if (denGroup) {
            flushText();
            const fracKey = `${keyPrefix}-frac-${nodeCounter++}`;
            nodes.push(
              <span
                key={fracKey}
                className="inline-flex flex-col items-center align-middle mx-0.5 leading-tight text-[0.9em]"
              >
                <span className="px-1 border-b border-current leading-tight">
                  {renderMathExpression(numGroup.content, `${fracKey}-n`)}
                </span>
                <span className="px-1 leading-tight">
                  {renderMathExpression(denGroup.content, `${fracKey}-d`)}
                </span>
              </span>
            );
            i = denGroup.nextIndex;
            continue;
          }
        }
      }

      // \sqrt[n]{expr} or \sqrt{expr}
      if (cmd === 'sqrt') {
        const indexGroup = readBracketGroup(expr, cmdEnd);
        const bodyStart = indexGroup ? indexGroup.nextIndex : cmdEnd;
        const bodyGroup = readBracedGroup(expr, bodyStart);
        if (bodyGroup) {
          flushText();
          const sqrtKey = `${keyPrefix}-sqrt-${nodeCounter++}`;
          nodes.push(
            <span key={sqrtKey} className="inline-flex items-baseline align-baseline mx-0.5">
              {indexGroup && (
                <sup className="text-[0.65em] mr-[-0.1em] leading-none">
                  {renderMathExpression(indexGroup.content, `${sqrtKey}-idx`)}
                </sup>
              )}
              <span aria-hidden="true" className="leading-none select-none">
                √
              </span>
              <span className="border-t border-current pl-0.5 pr-0.5 leading-tight">
                {renderMathExpression(bodyGroup.content, `${sqrtKey}-body`)}
              </span>
            </span>
          );
          i = bodyGroup.nextIndex;
          continue;
        }
      }

      // Symbol lookup
      if (Object.prototype.hasOwnProperty.call(LATEX_SYMBOLS, cmd)) {
        textBuf += LATEX_SYMBOLS[cmd];
        i = cmdEnd;
        continue;
      }

      // Unknown command fallback: render literally without throwing
      textBuf += `\\${cmd}`;
      i = cmdEnd;
      continue;
    }

    // Superscript ^
    if (ch === '^') {
      flushText();
      const atom = readScriptAtom(expr, i + 1);
      const supKey = `${keyPrefix}-sup-${nodeCounter++}`;
      nodes.push(
        <sup key={supKey} className="text-[0.75em] leading-none">
          {renderMathExpression(atom.content, supKey)}
        </sup>
      );
      i = atom.nextIndex;
      continue;
    }

    // Subscript _
    if (ch === '_') {
      flushText();
      const atom = readScriptAtom(expr, i + 1);
      const subKey = `${keyPrefix}-sub-${nodeCounter++}`;
      nodes.push(
        <sub key={subKey} className="text-[0.75em] leading-none">
          {renderMathExpression(atom.content, subKey)}
        </sub>
      );
      i = atom.nextIndex;
      continue;
    }

    // Braced group without command: render inner content directly
    if (ch === '{') {
      const grp = readBracedGroup(expr, i);
      if (grp) {
        flushText();
        const grpKey = `${keyPrefix}-grp-${nodeCounter++}`;
        nodes.push(
          <React.Fragment key={grpKey}>
            {renderMathExpression(grp.content, grpKey)}
          </React.Fragment>
        );
        i = grp.nextIndex;
        continue;
      }
    }

    textBuf += ch;
    i++;
  }

  flushText();
  return { nodes, nextIndex: i };
}

export const CbtMathText: React.FC<CbtMathTextProps> = ({ text, className }) => {
  const segments = useMemo(() => tokenizeMathSegments(text ?? ''), [text]);

  if (!text) {
    return null;
  }

  return (
    <span className={`whitespace-pre-wrap break-words ${className ?? ''}`.trim()}>
      {segments.map((seg, idx) => {
        if (seg.type === 'text') {
          return <React.Fragment key={`seg-${idx}`}>{seg.content}</React.Fragment>;
        }
        if (seg.type === 'display') {
          return (
            <span
              key={`seg-${idx}`}
              className="block my-2 text-center font-serif text-[1.05em] overflow-x-auto"
            >
              {renderMathExpression(seg.content, `d-${idx}`)}
            </span>
          );
        }
        return (
          <span key={`seg-${idx}`} className="font-serif inline">
            {renderMathExpression(seg.content, `i-${idx}`)}
          </span>
        );
      })}
    </span>
  );
};

export default CbtMathText;
