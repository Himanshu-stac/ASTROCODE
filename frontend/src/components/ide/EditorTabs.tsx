import {
  CheckCircle2,
  Map as MapIcon,
  Save,
  Search,
  Sparkles,
  SunMoon,
  X,
} from 'lucide-react';
import { EDITOR_LANGUAGES } from '../../lib/codeUtils';
import type { ProjectFileNode } from '../../types/api';
import { detectLanguageKey, FileIcon } from '../project/FileIcon';
import { Badge } from '../ui/Badge';
import { Button } from '../ui/Button';

interface EditorTabsProps {
  openTabs: ProjectFileNode[];
  selectedFile: ProjectFileNode | null;
  activeFilePath: string;
  draftContents: Record<string, string>;
  savingFileIds: Record<string, boolean>;
  canEdit: boolean;
  editorTheme: 'vs-dark' | 'light';
  minimapEnabled: boolean;
  autoSaveEnabled: boolean;
  onSelectTab: (fileId: string) => void;
  onCloseTab: (fileId: string) => void;
  onLanguageChange: (fileId: string, language: string) => void;
  onFormatCode: () => void;
  onOpenFind: () => void;
  onToggleTheme: () => void;
  onToggleMinimap: () => void;
  onToggleAutoSave: () => void;
  onSaveFile: () => void;
}

export function EditorTabs({
  openTabs,
  selectedFile,
  activeFilePath,
  draftContents,
  savingFileIds,
  canEdit,
  editorTheme,
  minimapEnabled,
  autoSaveEnabled,
  onSelectTab,
  onCloseTab,
  onLanguageChange,
  onFormatCode,
  onOpenFind,
  onToggleTheme,
  onToggleMinimap,
  onToggleAutoSave,
  onSaveFile,
}: EditorTabsProps) {
  const activeLanguage = selectedFile
    ? detectLanguageKey(selectedFile.name, selectedFile.language)
    : 'plaintext';
  const isSelectedDirty =
    selectedFile !== null &&
    (draftContents[selectedFile.id] ?? selectedFile.content) !== selectedFile.content;
  const isSelectedSaving = selectedFile ? Boolean(savingFileIds[selectedFile.id]) : false;

  return (
    <div className="shrink-0 border-b border-border-subtle bg-surface">
      {/* Multi-file tab strip */}
      <div
        role="tablist"
        aria-label="Open file tabs"
        className="flex items-center overflow-x-auto border-b border-border-subtle bg-canvas"
      >
        {openTabs.length === 0 ? (
          <div className="px-3 py-2 text-[11px] text-content-muted">No open tabs</div>
        ) : (
          openTabs.map((tab) => {
            const active = selectedFile?.id === tab.id;
            const dirty = (draftContents[tab.id] ?? tab.content) !== tab.content;
            return (
              <div
                key={tab.id}
                role="tab"
                aria-selected={active}
                className={`group flex shrink-0 items-center gap-1.5 border-r border-border-subtle px-3 py-2 text-xs transition-colors ${
                  active
                    ? 'border-t-2 border-t-accent-primary bg-surface text-content-primary'
                    : 'border-t-2 border-t-transparent bg-canvas text-content-secondary hover:bg-panel hover:text-content-primary'
                }`}
              >
                <button
                  type="button"
                  onClick={() => onSelectTab(tab.id)}
                  className="flex items-center gap-1.5 text-left"
                >
                  <FileIcon name={tab.name} nodeType="FILE" language={tab.language} />
                  <span className="font-mono text-[12px]">{tab.name}</span>
                </button>

                {dirty && (
                  <span
                    title="Unsaved changes"
                    aria-label={`${tab.name} has unsaved changes`}
                    className="h-2 w-2 rounded-full bg-status-warning"
                  />
                )}

                <button
                  type="button"
                  onClick={() => onCloseTab(tab.id)}
                  aria-label={`Close ${tab.name}`}
                  title={`Close ${tab.name}`}
                  className="ml-1 rounded p-0.5 text-content-muted hover:bg-panel hover:text-content-primary"
                >
                  <X className="h-3 w-3" />
                </button>
              </div>
            );
          })
        )}
      </div>

      {/* Active file breadcrumb & editor actions bar */}
      {selectedFile && (
        <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-1.5 text-xs">
          <div className="flex min-w-0 items-center gap-2">
            <span className="truncate font-mono text-[11px] text-content-secondary">
              {activeFilePath}
            </span>
            {isSelectedSaving ? (
              <Badge variant="warning" className="text-[10px]">
                Saving...
              </Badge>
            ) : isSelectedDirty ? (
              <Badge variant="warning" className="text-[10px]">
                Unsaved
              </Badge>
            ) : (
              <span className="inline-flex items-center gap-1 text-[11px] text-status-success">
                <CheckCircle2 className="h-3 w-3" />
                Synced
              </span>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            <select
              aria-label="Editor language"
              value={activeLanguage}
              disabled={!canEdit}
              onChange={(e) => onLanguageChange(selectedFile.id, e.target.value)}
              className="h-7 rounded border border-border-subtle bg-canvas px-2 font-mono text-[11px] text-content-primary focus:border-accent-primary focus:outline-none disabled:opacity-60"
            >
              {EDITOR_LANGUAGES.map((lang) => (
                <option key={lang.value} value={lang.value}>
                  {lang.label}
                </option>
              ))}
            </select>

            {canEdit && (
              <button
                type="button"
                onClick={onFormatCode}
                title="Format code (Shift+Alt+F)"
                className="inline-flex items-center gap-1 rounded border border-border-subtle bg-canvas px-2 py-1 text-[11px] text-content-secondary hover:border-border-strong hover:text-content-primary"
              >
                <Sparkles className="h-3 w-3" />
                Format
              </button>
            )}

            <button
              type="button"
              onClick={onOpenFind}
              title="Find & Replace (Ctrl+F / Ctrl+H)"
              className="inline-flex items-center gap-1 rounded border border-border-subtle bg-canvas px-2 py-1 text-[11px] text-content-secondary hover:border-border-strong hover:text-content-primary"
            >
              <Search className="h-3 w-3" />
              Find
            </button>

            <button
              type="button"
              onClick={onToggleMinimap}
              title="Toggle minimap"
              aria-pressed={minimapEnabled}
              className={`inline-flex items-center gap-1 rounded border px-2 py-1 text-[11px] transition-colors ${
                minimapEnabled
                  ? 'border-accent-primary/40 bg-accent-primary/10 text-accent-primary'
                  : 'border-border-subtle bg-canvas text-content-secondary hover:text-content-primary'
              }`}
            >
              <MapIcon className="h-3 w-3" />
              Minimap
            </button>

            <button
              type="button"
              onClick={onToggleTheme}
              title="Toggle light/dark editor theme"
              className="inline-flex items-center gap-1 rounded border border-border-subtle bg-canvas px-2 py-1 text-[11px] text-content-secondary hover:border-border-strong hover:text-content-primary"
            >
              <SunMoon className="h-3 w-3" />
              {editorTheme === 'vs-dark' ? 'Dark' : 'Light'}
            </button>

            {canEdit && (
              <>
                <button
                  type="button"
                  onClick={onToggleAutoSave}
                  title="Toggle debounced auto-save"
                  aria-pressed={autoSaveEnabled}
                  className={`rounded border px-2 py-1 text-[11px] transition-colors ${
                    autoSaveEnabled
                      ? 'border-status-success/40 bg-status-success/10 text-status-success'
                      : 'border-border-subtle bg-canvas text-content-muted'
                  }`}
                >
                  Auto-Save: {autoSaveEnabled ? 'ON' : 'OFF'}
                </button>
                <Button
                  size="sm"
                  loading={isSelectedSaving}
                  disabled={!isSelectedDirty}
                  leftIcon={<Save className="h-3 w-3" />}
                  onClick={onSaveFile}
                  className="h-7 px-2.5 text-[11px]"
                >
                  Save
                </Button>
              </>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
