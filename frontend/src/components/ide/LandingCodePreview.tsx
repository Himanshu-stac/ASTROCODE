import { Fragment, memo } from 'react';

interface LandingCodePreviewProps {
  code: string;
  language: 'java' | 'python' | 'cpp';
}

const KEYWORDS: Record<'java' | 'python' | 'cpp', Set<string>> = {
  java: new Set([
    'import', 'public', 'class', 'static', 'int', 'new', 'for', 'if', 'return',
  ]),
  python: new Set([
    'from', 'import', 'def', 'for', 'in', 'if', 'return',
  ]),
  cpp: new Set([
    'for', 'if', 'auto', 'const', 'return', 'static_cast',
  ]),
};

const TYPES: Record<'java' | 'python' | 'cpp', Set<string>> = {
  java: new Set(['Map', 'Integer', 'HashMap', 'CollaborativeSolver']),
  python: new Set(['List', 'dict', 'int', 'enumerate']),
  cpp: new Set(['std', 'vector', 'unordered_map', 'int']),
};

const TOKEN_RE =
  /(\/\/.*$|#include\b|#.*$|"(?:\\.|[^"])*"|'(?:\\.|[^'])*'|\b\d+\b|\b[A-Za-z_][A-Za-z0-9_]*\b)/gm;

function renderHighlightedLine(line: string, language: 'java' | 'python' | 'cpp') {
  if (!line) return ' ';
  const parts: Array<{ text: string; cls?: string }> = [];
  let lastIndex = 0;

  for (const match of line.matchAll(TOKEN_RE)) {
    const idx = match.index ?? 0;
    if (idx > lastIndex) {
      parts.push({ text: line.slice(lastIndex, idx) });
    }
    const token = match[0];
    let cls: string | undefined;
    if (token.startsWith('//') || (language === 'python' && token.startsWith('#'))) {
      cls = 'text-[#6A9955]';
    } else if (token === '#include') {
      cls = 'text-[#C586C0]';
    } else if (token.startsWith('"') || token.startsWith("'") || token.startsWith('<')) {
      cls = 'text-[#CE9178]';
    } else if (/^\d+$/.test(token)) {
      cls = 'text-[#B5CEA8]';
    } else if (KEYWORDS[language].has(token)) {
      cls = 'text-[#569CD6]';
    } else if (TYPES[language].has(token)) {
      cls = 'text-[#4EC9B0]';
    }
    parts.push({ text: token, cls });
    lastIndex = idx + token.length;
  }

  if (lastIndex < line.length) {
    parts.push({ text: line.slice(lastIndex) });
  }

  return parts.map((part, idx) =>
    part.cls ? (
      <span key={idx} className={part.cls}>
        {part.text}
      </span>
    ) : (
      <Fragment key={idx}>{part.text}</Fragment>
    ),
  );
}

export const LandingCodePreview = memo(function LandingCodePreview({
  code,
  language,
}: LandingCodePreviewProps) {
  const lines = code.split('\n');

  return (
    <div
      className="h-72 overflow-auto bg-[#1E1E1E] py-3 font-mono text-[12px] leading-[1.5] text-[#D4D4D4]"
      aria-label={`${language} code preview`}
    >
      <table className="w-full border-collapse">
        <tbody>
          {lines.map((line, idx) => (
            <tr key={idx}>
              <td className="w-8 select-none pr-2.5 text-right text-[11px] text-[#858585]">
                {idx + 1}
              </td>
              <td className="whitespace-pre pr-4">
                {renderHighlightedLine(line, language)}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
});
