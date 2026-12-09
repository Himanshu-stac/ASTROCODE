import { forwardRef, useEffect, useImperativeHandle, useRef, useState } from 'react';
import Editor, { type OnMount } from '@monaco-editor/react';
import type * as Monaco from 'monaco-editor';
import { MonacoBinding } from 'y-monaco';
import { WebsocketProvider } from 'y-websocket';
import * as Y from 'yjs';
import { claimDocumentSeed } from '../../lib/api';
import { formatCodeByLanguage, toMonacoLanguage } from '../../lib/codeUtils';
import {
  buildAwarenessCursorCss,
  colorForUser,
  encodeYjsStateBase64,
  extractActiveCollaborators,
  getYjsWebSocketBaseUrl,
} from '../../lib/collaboration';
import { useAuthStore } from '../../store/useAuthStore';
import type { ActiveCollaborator, CrdtConnectionStatus } from '../../types/api';
import { ensureMonacoConfigured } from './monacoConfig';

export interface CodeEditorHandle {
  formatDocument: () => void;
  openFind: () => void;
  openReplace: () => void;
  revealLine: (line: number, column?: number) => void;
  getEncodedStateBase64: () => string | null;
}

interface CodeEditorPaneProps {
  fileId: string;
  roomId?: string;
  initialContent: string;
  language: string;
  value: string;
  theme: 'vs-dark' | 'light';
  fontSize: number;
  minimapEnabled: boolean;
  readOnly: boolean;
  accessToken: string | null;
  currentUser: {
    id: string;
    username: string;
    fullName: string;
    role: string;
  } | null;
  onChange: (nextValue: string) => void;
  onSaveShortcut: () => void;
  onCursorChange: (pos: { line: number; column: number }) => void;
  onSelectionChange?: (selectedText: string) => void;
  onConnectionChange: (status: CrdtConnectionStatus) => void;
  onSyncedChange: (synced: boolean) => void;
  onCollaboratorsChange: (collaborators: ActiveCollaborator[]) => void;
  onVersionRestored?: () => void;
  onLogEvent?: (level: 'info' | 'success' | 'error', message: string) => void;
}

export const CodeEditorPane = forwardRef<CodeEditorHandle, CodeEditorPaneProps>(
  function CodeEditorPane(
    {
      fileId,
      roomId,
      initialContent,
      language,
      value,
      theme,
      fontSize,
      minimapEnabled,
      readOnly,
      accessToken,
      currentUser,
      onChange,
      onSaveShortcut,
      onCursorChange,
      onSelectionChange,
      onConnectionChange,
      onSyncedChange,
      onCollaboratorsChange,
      onVersionRestored,
      onLogEvent,
    },
    ref,
  ) {
    const editorRef = useRef<Monaco.editor.IStandaloneCodeEditor | null>(null);
    const ydocRef = useRef<Y.Doc | null>(null);
    const providerRef = useRef<WebsocketProvider | null>(null);
    const bindingRef = useRef<MonacoBinding | null>(null);
    const [realEditorMounted, setRealEditorMounted] = useState(false);
    const [monacoReady, setMonacoReady] = useState(import.meta.env.MODE === 'test');
    const [cursorCss, setCursorCss] = useState('');

    useEffect(() => {
      if (monacoReady) return;
      let active = true;
      void ensureMonacoConfigured().then(() => {
        if (active) setMonacoReady(true);
      });
      return () => {
        active = false;
      };
    }, [monacoReady]);

    const saveShortcutRef = useRef(onSaveShortcut);
    const valueRef = useRef(value);
    const languageRef = useRef(language);
    const onChangeRef = useRef(onChange);
    const onSelectionChangeRef = useRef(onSelectionChange);
    const initialContentRef = useRef(initialContent);
    const readOnlyRef = useRef(readOnly);
    const onConnectionChangeRef = useRef(onConnectionChange);
    const onSyncedChangeRef = useRef(onSyncedChange);
    const onCollaboratorsChangeRef = useRef(onCollaboratorsChange);
    const onVersionRestoredRef = useRef(onVersionRestored);
    const onLogEventRef = useRef(onLogEvent);

    saveShortcutRef.current = onSaveShortcut;
    valueRef.current = value;
    languageRef.current = language;
    onChangeRef.current = onChange;
    onSelectionChangeRef.current = onSelectionChange;
    initialContentRef.current = initialContent;
    readOnlyRef.current = readOnly;
    onConnectionChangeRef.current = onConnectionChange;
    onSyncedChangeRef.current = onSyncedChange;
    onCollaboratorsChangeRef.current = onCollaboratorsChange;
    onVersionRestoredRef.current = onVersionRestored;
    onLogEventRef.current = onLogEvent;

    // Tear down CRDT session whenever fileId or roomId changes or component unmounts
    useEffect(() => {
      return () => {
        bindingRef.current?.destroy();
        bindingRef.current = null;
        if (providerRef.current) {
          providerRef.current.awareness.setLocalState(null);
          providerRef.current.destroy();
          providerRef.current = null;
        }
        ydocRef.current?.destroy();
        ydocRef.current = null;
        editorRef.current = null;
        setRealEditorMounted(false);
        setCursorCss('');
        onCollaboratorsChangeRef.current([]);
        onSyncedChangeRef.current(false);
        onConnectionChangeRef.current('disconnected');
      };
    }, [fileId, roomId]);

    useEffect(() => {
      const provider = providerRef.current;
      if (!provider || !currentUser) return;
      provider.awareness.setLocalStateField('user', {
        id: currentUser.id,
        username: currentUser.username,
        name: currentUser.fullName,
        color: colorForUser(currentUser.id || currentUser.username),
        role: currentUser.role,
      });
    }, [currentUser]);

    const runFormat = () => {
      if (readOnlyRef.current) return;
      const editor = editorRef.current;
      const monacoLang = toMonacoLanguage(languageRef.current);
      if (
        editor &&
        (monacoLang === 'javascript' || monacoLang === 'typescript' || monacoLang === 'json')
      ) {
        const action = editor.getAction('editor.action.formatDocument');
        if (action) {
          void action.run();
          return;
        }
      }

      if (editor) {
        const model = editor.getModel();
        if (model) {
          const current = model.getValue();
          const formatted = formatCodeByLanguage(current, languageRef.current);
          if (formatted !== current) {
            model.pushEditOperations(
              [],
              [{ range: model.getFullModelRange(), text: formatted }],
              () => null,
            );
          }
          return;
        }
      }

      const formatted = formatCodeByLanguage(valueRef.current, languageRef.current);
      if (formatted !== valueRef.current) {
        onChangeRef.current(formatted);
      }
    };

    useImperativeHandle(ref, () => ({
      formatDocument: runFormat,
      openFind: () => {
        editorRef.current?.focus();
        void editorRef.current?.getAction('actions.find')?.run();
      },
      openReplace: () => {
        editorRef.current?.focus();
        void editorRef.current?.getAction('editor.action.startFindReplaceAction')?.run();
      },
      revealLine: (line: number, column = 1) => {
        const editor = editorRef.current;
        if (!editor) return;
        editor.revealLineInCenter(line);
        editor.setPosition({ lineNumber: line, column });
        editor.focus();
      },
      getEncodedStateBase64: () => {
        if (!ydocRef.current) return null;
        return encodeYjsStateBase64(ydocRef.current);
      },
    }));

    const handleMount: OnMount = (editor, monaco) => {
      editorRef.current = editor;
      setRealEditorMounted(true);

      editor.onDidChangeCursorPosition((event) => {
        onCursorChange({
          line: event.position.lineNumber,
          column: event.position.column,
        });
      });

      editor.onDidChangeCursorSelection((event) => {
        const m = editor.getModel();
        if (!m) return;
        const selected = m.getValueInRange(event.selection);
        onSelectionChangeRef.current?.(selected);
      });

      editor.addCommand(monaco.KeyMod.CtrlCmd | monaco.KeyCode.KeyS, () => {
        saveShortcutRef.current();
      });

      editor.addCommand(
        monaco.KeyMod.Shift | monaco.KeyMod.Alt | monaco.KeyCode.KeyF,
        () => {
          runFormat();
        },
      );

      const model = editor.getModel();
      if (!model || !accessToken || !currentUser) {
        return;
      }

      const ydoc = new Y.Doc();
      const ytext = ydoc.getText('monaco');
      ydocRef.current = ydoc;

      const wsBaseUrl = getYjsWebSocketBaseUrl();
      const wsParams: Record<string, string> = roomId
        ? { token: accessToken, roomId }
        : { token: accessToken };
      const provider = new WebsocketProvider(wsBaseUrl, fileId, ydoc, {
        params: wsParams,
        disableBc: true,
      });
      providerRef.current = provider;

      const myColor = colorForUser(currentUser.id || currentUser.username);
      provider.awareness.setLocalStateField('user', {
        id: currentUser.id,
        username: currentUser.username,
        name: currentUser.fullName,
        color: myColor,
        role: currentUser.role,
      });

      const refreshAwarenessUi = () => {
        const states = provider.awareness.getStates() as Map<number, Record<string, unknown>>;
        setCursorCss(buildAwarenessCursorCss(states, ydoc.clientID));
        onCollaboratorsChangeRef.current(extractActiveCollaborators(states, ydoc.clientID));
      };

      provider.awareness.on('change', refreshAwarenessUi);
      refreshAwarenessUi();

      onConnectionChangeRef.current('connecting');
      provider.on('status', (event: { status: 'connected' | 'disconnected' | 'connecting' }) => {
        onConnectionChangeRef.current(event.status);
        if (event.status === 'disconnected') {
          onSyncedChangeRef.current(false);
          // Refresh token param if accessToken rotated while offline
          const latestToken = useAuthStore.getState().accessToken;
          if (latestToken) {
            provider.params = roomId
              ? { token: latestToken, roomId }
              : { token: latestToken };
          }
        }
      });

      provider.on('connection-close', (event: CloseEvent | null) => {
        if (event?.code === 4409) {
          onLogEventRef.current?.('info', 'Project restored to another version — resynchronizing...');
          onVersionRestoredRef.current?.();
        }
      });

      const handleTextObserver = () => {
        onChangeRef.current(ytext.toString());
      };
      ytext.observe(handleTextObserver);

      let bindingCreated = false;
      const attachBinding = () => {
        if (bindingCreated || editorRef.current !== editor) return;
        bindingCreated = true;
        bindingRef.current = new MonacoBinding(
          ytext,
          model,
          new Set([editor]),
          provider.awareness,
        );
      };

      provider.on('sync', async (isSynced: boolean) => {
        onSyncedChangeRef.current(isSynced);
        if (!isSynced) return;

        if (ytext.length === 0 && initialContentRef.current.length > 0 && !readOnlyRef.current) {
          try {
            const claim = await claimDocumentSeed(fileId);
            if (claim.shouldSeed && ytext.length === 0 && ydocRef.current === ydoc) {
              ydoc.transact(() => {
                ytext.insert(0, initialContentRef.current);
              }, 'seed');
            }
          } catch {
            // Another peer or permission state already seeded
          }
        }

        if (!bindingCreated) {
          // If a read-only viewer opened an unseeded file before an editor joined, wait to bind
          // until ytext receives content unless ytext already has content or file is empty.
          if (ytext.length > 0 || initialContentRef.current.length === 0 || !readOnlyRef.current) {
            attachBinding();
          } else {
            const onceSeeded = () => {
              if (ytext.length > 0) {
                ytext.unobserve(onceSeeded);
                attachBinding();
              }
            };
            ytext.observe(onceSeeded);
          }
        }

        if (ytext.length > 0) {
          onChangeRef.current(ytext.toString());
        }
        onLogEventRef.current?.('success', 'CRDT WebSocket synced');
      });
    };

    return (
      <div className="h-full w-full overflow-hidden">
        {cursorCss && <style data-yjs-cursors="true">{cursorCss}</style>}
        {monacoReady ? (
          <Editor
            key={fileId}
            height="100%"
            path={`file:///${fileId}`}
            language={toMonacoLanguage(language)}
            theme={theme}
            value={realEditorMounted ? undefined : value}
            loading={
              <div className="flex h-full items-center justify-center bg-[#1E1E1E] text-xs text-content-secondary">
                Initializing ASTROCODE Editor...
              </div>
            }
            onChange={
              realEditorMounted
                ? undefined
                : (nextVal) => onChange(nextVal ?? '')
            }
            onMount={handleMount}
            options={{
              readOnly,
              lineNumbers: 'on',
              autoIndent: 'full',
              formatOnPaste: true,
              minimap: { enabled: minimapEnabled },
              fontSize,
              fontFamily: "'JetBrains Mono', 'Fira Code', monospace",
              tabSize: 4,
              insertSpaces: true,
              automaticLayout: true,
              scrollBeyondLastLine: false,
              smoothScrolling: true,
              find: {
                addExtraSpaceOnTop: false,
                autoFindInSelection: 'never',
              },
              padding: { top: 12 },
            }}
          />
        ) : (
          <div className="flex h-full items-center justify-center bg-[#1E1E1E] text-xs text-content-secondary">
            Loading ASTROCODE Editor...
          </div>
        )}
      </div>
    );
  },
);
