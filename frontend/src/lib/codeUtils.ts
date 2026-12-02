import type { ProjectFileNode } from '../types/api';

export interface EditorProblem {
  id: string;
  fileId: string;
  fileName: string;
  line: number;
  column: number;
  severity: 'error' | 'warning';
  message: string;
}

export const EDITOR_LANGUAGES = [
  { value: 'java', label: 'Java' },
  { value: 'python', label: 'Python' },
  { value: 'c', label: 'C' },
  { value: 'cpp', label: 'C++' },
  { value: 'javascript', label: 'JavaScript' },
  { value: 'typescript', label: 'TypeScript' },
  { value: 'json', label: 'JSON' },
  { value: 'markdown', label: 'Markdown' },
  { value: 'plaintext', label: 'Plain Text' },
] as const;

export function toMonacoLanguage(lang: string): string {
  switch (lang.toLowerCase()) {
    case 'c':
    case 'cpp':
      return 'cpp';
    case 'java':
    case 'python':
    case 'javascript':
    case 'typescript':
    case 'json':
    case 'markdown':
      return lang.toLowerCase();
    default:
      return 'plaintext';
  }
}

export function buildFilePath(
  file: ProjectFileNode,
  filesById: Map<string, ProjectFileNode>,
): string {
  const parts: string[] = [file.name];
  let cursor = file.parentId ? filesById.get(file.parentId) : undefined;
  const visited = new Set<string>([file.id]);
  while (cursor && !visited.has(cursor.id)) {
    visited.add(cursor.id);
    parts.unshift(cursor.name);
    cursor = cursor.parentId ? filesById.get(cursor.parentId) : undefined;
  }
  return parts.join(' / ');
}

export function formatCodeByLanguage(code: string, language: string): string {
  const normalized = code.replace(/\r\n/g, '\n');
  const lang = language.toLowerCase();

  if (lang === 'json') {
    try {
      return `${JSON.stringify(JSON.parse(normalized), null, 2)}\n`;
    } catch {
      return normalized;
    }
  }

  if (lang === 'python' || lang === 'markdown' || lang === 'plaintext') {
    const lines = normalized.split('\n').map((line) => line.replace(/[ \t]+$/g, ''));
    return `${lines.join('\n').replace(/\n+$/g, '')}\n`;
  }

  // Brace-based formatting for Java, C, C++, JavaScript, TypeScript
  const lines = normalized.split('\n');
  const formatted: string[] = [];
  let indentLevel = 0;

  for (const rawLine of lines) {
    const trimmed = rawLine.trim();
    if (!trimmed) {
      if (formatted.length > 0 && formatted[formatted.length - 1] !== '') {
        formatted.push('');
      }
      continue;
    }

    if (/^[}\])]/.test(trimmed)) {
      indentLevel = Math.max(0, indentLevel - 1);
    }

    formatted.push(`${'    '.repeat(indentLevel)}${trimmed}`);

    // Adjust indent based on net braces outside basic string literals
    const stripped = trimmed.replace(/"(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'|\/\/.*$/g, '');
    const opens = (stripped.match(/\{/g) || []).length;
    const closes = (stripped.match(/\}/g) || []).length;
    const startsWithClose = /^\}/.test(trimmed);
    indentLevel = Math.max(0, indentLevel + opens - (startsWithClose ? closes - 1 : closes));
  }

  return `${formatted.join('\n').replace(/\n+$/g, '')}\n`;
}

export function analyzeProblems(
  files: ProjectFileNode[],
  draftContents: Record<string, string>,
): EditorProblem[] {
  const problems: EditorProblem[] = [];

  for (const file of files) {
    if (file.nodeType !== 'FILE') continue;
    const content = draftContents[file.id] ?? file.content;
    const lang = (file.language || '').toLowerCase();
    const lowerName = file.name.toLowerCase();

    if (lang === 'json' || lowerName.endsWith('.json')) {
      if (content.trim()) {
        try {
          JSON.parse(content);
        } catch (err) {
          problems.push({
            id: `${file.id}-json`,
            fileId: file.id,
            fileName: file.name,
            line: 1,
            column: 1,
            severity: 'error',
            message: err instanceof Error ? err.message : 'Invalid JSON syntax',
          });
        }
      }
      continue;
    }

    if (
      ['java', 'c', 'cpp', 'javascript', 'typescript'].includes(lang) ||
      /\.(java|c|cpp|cc|h|hpp|js|jsx|ts|tsx)$/.test(lowerName)
    ) {
      const stack: Array<{ char: string; line: number; col: number }> = [];
      const pairs: Record<string, string> = { ')': '(', '}': '{', ']': '[' };
      const lines = content.split('\n');

      for (let i = 0; i < lines.length; i += 1) {
        const line = lines[i];
        let inSingle = false;
        let inDouble = false;

        for (let j = 0; j < line.length; j += 1) {
          const ch = line[j];
          const prev = j > 0 ? line[j - 1] : '';
          if (!inDouble && ch === "'" && prev !== '\\') {
            inSingle = !inSingle;
            continue;
          }
          if (!inSingle && ch === '"' && prev !== '\\') {
            inDouble = !inDouble;
            continue;
          }
          if (inSingle || inDouble) continue;
          if (ch === '/' && line[j + 1] === '/') break;

          if (ch === '(' || ch === '{' || ch === '[') {
            stack.push({ char: ch, line: i + 1, col: j + 1 });
          } else if (ch === ')' || ch === '}' || ch === ']') {
            const top = stack.pop();
            if (!top || top.char !== pairs[ch]) {
              problems.push({
                id: `${file.id}-unmatched-${i}-${j}`,
                fileId: file.id,
                fileName: file.name,
                line: i + 1,
                column: j + 1,
                severity: 'error',
                message: `Unmatched closing '${ch}'`,
              });
              break;
            }
          }
        }
      }

      if (stack.length > 0) {
        const unclosed = stack[stack.length - 1];
        problems.push({
          id: `${file.id}-unclosed-${unclosed.line}-${unclosed.col}`,
          fileId: file.id,
          fileName: file.name,
          line: unclosed.line,
          column: unclosed.col,
          severity: 'warning',
          message: `Unclosed '${unclosed.char}'`,
        });
      }
    }
  }

  return problems;
}
