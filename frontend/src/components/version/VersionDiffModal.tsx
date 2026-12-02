import { useEffect, useState } from 'react';
import { FileCode2, GitCompare, X } from 'lucide-react';
import type { FileChangeType, VersionComparison } from '../../types/api';

interface VersionDiffModalProps {
  comparison: VersionComparison | null;
  onClose: () => void;
}

function changeBadgeClass(changeType: FileChangeType): string {
  switch (changeType) {
    case 'ADDED':
      return 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30';
    case 'DELETED':
      return 'bg-rose-500/15 text-rose-300 border-rose-500/30';
    default:
      return 'bg-amber-500/15 text-amber-300 border-amber-500/30';
  }
}

export function VersionDiffModal({ comparison, onClose }: VersionDiffModalProps) {
  const [selectedPath, setSelectedPath] = useState<string | null>(null);

  useEffect(() => {
    if (comparison && comparison.files.length > 0) {
      setSelectedPath(comparison.files[0].filePath);
    } else {
      setSelectedPath(null);
    }
  }, [comparison]);

  if (!comparison) {
    return null;
  }

  const activeFile =
    comparison.files.find((file) => file.filePath === selectedPath) ?? comparison.files[0] ?? null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Version comparison diff"
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/80 p-4 backdrop-blur-sm"
    >
      <div className="flex h-[82vh] w-full max-w-5xl flex-col overflow-hidden rounded-xl border border-slate-800 bg-slate-900 shadow-2xl">
        <div className="flex items-center justify-between border-b border-slate-800 px-5 py-3.5">
          <div className="flex items-center gap-3">
            <GitCompare className="h-4 w-4 text-indigo-400" />
            <div>
              <h2 className="text-sm font-semibold text-slate-100">
                {comparison.baseLabel} <span className="text-slate-500">&rarr;</span>{' '}
                {comparison.targetLabel}
              </h2>
              <p className="text-xs text-slate-400">
                {comparison.files.length} changed file{comparison.files.length === 1 ? '' : 's'}{' '}
                <span className="ml-2 text-emerald-400">+{comparison.totalAdditions}</span>{' '}
                <span className="text-rose-400">-{comparison.totalDeletions}</span>
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close diff modal"
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-800 hover:text-slate-100"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {comparison.files.length === 0 ? (
          <div className="flex flex-1 items-center justify-center p-8 text-sm text-slate-400">
            No file differences detected between {comparison.baseLabel} and {comparison.targetLabel}.
          </div>
        ) : (
          <div className="flex min-h-0 flex-1 flex-col md:flex-row">
            <aside className="w-full shrink-0 overflow-y-auto border-b border-slate-800 bg-slate-950/60 p-2 md:w-64 md:border-b-0 md:border-r">
              <div className="px-2 py-1 text-[10px] font-semibold uppercase tracking-wider text-slate-500">
                Modified Files ({comparison.files.length})
              </div>
              <div className="mt-1 space-y-1">
                {comparison.files.map((file) => {
                  const selected = activeFile?.filePath === file.filePath;
                  return (
                    <button
                      key={file.filePath}
                      type="button"
                      onClick={() => setSelectedPath(file.filePath)}
                      className={`flex w-full items-center justify-between rounded-md px-2.5 py-2 text-left text-xs transition ${
                        selected
                          ? 'bg-indigo-500/15 text-indigo-200 ring-1 ring-indigo-500/40'
                          : 'text-slate-300 hover:bg-slate-800/70'
                      }`}
                    >
                      <span className="flex min-w-0 items-center gap-1.5">
                        <FileCode2 className="h-3.5 w-3.5 shrink-0 text-slate-400" />
                        <span className="truncate font-mono">{file.filePath}</span>
                      </span>
                      <span className="ml-2 shrink-0 text-[10px] text-slate-400">
                        <span className="text-emerald-400">+{file.additions}</span>{' '}
                        <span className="text-rose-400">-{file.deletions}</span>
                      </span>
                    </button>
                  );
                })}
              </div>
            </aside>

            {activeFile && (
              <div className="flex min-w-0 flex-1 flex-col overflow-hidden">
                <div className="flex items-center justify-between border-b border-slate-800 bg-slate-900/90 px-4 py-2">
                  <div className="flex items-center gap-2">
                    <span className="font-mono text-xs text-slate-200">{activeFile.filePath}</span>
                    <span
                      className={`rounded border px-1.5 py-0.5 text-[10px] font-medium ${changeBadgeClass(
                        activeFile.changeType,
                      )}`}
                    >
                      {activeFile.changeType}
                    </span>
                  </div>
                  <div className="text-xs">
                    <span className="text-emerald-400">+{activeFile.additions}</span>{' '}
                    <span className="text-rose-400">-{activeFile.deletions}</span>
                  </div>
                </div>

                <div className="flex-1 overflow-auto bg-slate-950 font-mono text-xs leading-5">
                  {activeFile.lines.length === 0 ? (
                    <div className="p-6 text-slate-500">Empty file content.</div>
                  ) : (
                    <table className="w-full border-collapse">
                      <tbody>
                        {activeFile.lines.map((line, index) => {
                          const isAdded = line.kind === 'ADDED';
                          const isRemoved = line.kind === 'REMOVED';
                          const rowBg = isAdded
                            ? 'bg-emerald-950/45 text-emerald-200'
                            : isRemoved
                              ? 'bg-rose-950/45 text-rose-200'
                              : 'text-slate-300';
                          const symbol = isAdded ? '+' : isRemoved ? '-' : ' ';
                          return (
                            <tr key={`${index}-${line.oldLineNumber}-${line.newLineNumber}`} className={rowBg}>
                              <td className="w-11 select-none border-r border-slate-800/70 px-2 py-0.5 text-right text-[11px] text-slate-500">
                                {line.oldLineNumber ?? ''}
                              </td>
                              <td className="w-11 select-none border-r border-slate-800/70 px-2 py-0.5 text-right text-[11px] text-slate-500">
                                {line.newLineNumber ?? ''}
                              </td>
                              <td className="w-5 select-none px-1.5 py-0.5 text-center font-semibold">
                                {symbol}
                              </td>
                              <td className="whitespace-pre-wrap break-all px-2 py-0.5">
                                {line.text}
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  )}
                </div>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
