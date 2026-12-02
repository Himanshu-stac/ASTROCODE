import { Braces, Coffee, File, FileCode2, FileText, Folder, FolderOpen } from 'lucide-react';
import type { FileNodeType } from '../../types/api';

interface FileIconProps {
  name: string;
  nodeType: FileNodeType;
  language?: string | null;
  expanded?: boolean;
  className?: string;
}

export function detectLanguageKey(name: string, language?: string | null): string {
  const lower = name.toLowerCase();
  if (lower.endsWith('.java')) return 'java';
  if (lower.endsWith('.py')) return 'python';
  if (lower.endsWith('.cpp') || lower.endsWith('.cc') || lower.endsWith('.cxx') || lower.endsWith('.hpp') || lower.endsWith('.h')) {
    return 'cpp';
  }
  if (lower.endsWith('.c')) return 'c';
  if (lower.endsWith('.js') || lower.endsWith('.jsx') || lower.endsWith('.mjs')) return 'javascript';
  if (lower.endsWith('.ts') || lower.endsWith('.tsx')) return 'typescript';
  if (lower.endsWith('.json')) return 'json';
  if (lower.endsWith('.md') || lower.endsWith('.mdx')) return 'markdown';
  return (language || 'plaintext').toLowerCase();
}

export function FileIcon({ name, nodeType, language, expanded = false, className = '' }: FileIconProps) {
  if (nodeType === 'FOLDER') {
    const Icon = expanded ? FolderOpen : Folder;
    return (
      <Icon
        data-testid="icon-folder"
        className={`h-4 w-4 shrink-0 text-amber-400 ${className}`}
      />
    );
  }

  const key = detectLanguageKey(name, language);

  switch (key) {
    case 'java':
      return (
        <span
          data-testid="icon-java"
          title="Java"
          className={`inline-flex h-4 w-4 shrink-0 items-center justify-center rounded bg-orange-500/20 text-orange-400 ${className}`}
        >
          <Coffee className="h-3 w-3" />
        </span>
      );
    case 'python':
      return (
        <span
          data-testid="icon-python"
          title="Python"
          className={`inline-flex h-4 w-4 shrink-0 items-center justify-center rounded bg-sky-500/20 font-mono text-[9px] font-bold text-sky-400 ${className}`}
        >
          PY
        </span>
      );
    case 'c':
      return (
        <span
          data-testid="icon-c"
          title="C"
          className={`inline-flex h-4 w-4 shrink-0 items-center justify-center rounded bg-blue-500/20 font-mono text-[10px] font-bold text-blue-400 ${className}`}
        >
          C
        </span>
      );
    case 'cpp':
      return (
        <span
          data-testid="icon-cpp"
          title="C++"
          className={`inline-flex h-4 w-4 shrink-0 items-center justify-center rounded bg-indigo-500/20 font-mono text-[8px] font-bold text-indigo-300 ${className}`}
        >
          C++
        </span>
      );
    case 'javascript':
      return (
        <span
          data-testid="icon-javascript"
          title="JavaScript"
          className={`inline-flex h-4 w-4 shrink-0 items-center justify-center rounded bg-yellow-400/20 font-mono text-[9px] font-bold text-yellow-300 ${className}`}
        >
          JS
        </span>
      );
    case 'typescript':
      return (
        <span
          data-testid="icon-typescript"
          title="TypeScript"
          className={`inline-flex h-4 w-4 shrink-0 items-center justify-center rounded bg-cyan-500/20 font-mono text-[9px] font-bold text-cyan-300 ${className}`}
        >
          TS
        </span>
      );
    case 'json':
      return (
        <span
          data-testid="icon-json"
          title="JSON"
          className={`inline-flex h-4 w-4 shrink-0 items-center justify-center rounded bg-emerald-500/20 text-emerald-400 ${className}`}
        >
          <Braces className="h-3 w-3" />
        </span>
      );
    case 'markdown':
      return (
        <span
          data-testid="icon-markdown"
          title="Markdown"
          className={`inline-flex h-4 w-4 shrink-0 items-center justify-center rounded bg-purple-500/20 text-purple-300 ${className}`}
        >
          <FileText className="h-3 w-3" />
        </span>
      );
    default:
      return key === 'plaintext' ? (
        <File data-testid="icon-file" className={`h-4 w-4 shrink-0 text-content-muted ${className}`} />
      ) : (
        <FileCode2
          data-testid="icon-code"
          className={`h-4 w-4 shrink-0 text-content-secondary ${className}`}
        />
      );
  }
}
