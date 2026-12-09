import { useEffect, useState } from 'react';
import Editor from '@monaco-editor/react';
import { ensureMonacoConfigured } from './monacoConfig';

interface SandboxMonacoEditorProps {
  language: string;
  theme: 'vs-dark' | 'light';
  value: string;
  onChange: (next: string) => void;
}

export function SandboxMonacoEditor({
  language,
  theme,
  value,
  onChange,
}: SandboxMonacoEditorProps) {
  const [monacoReady, setMonacoReady] = useState(import.meta.env.MODE === 'test');

  useEffect(() => {
    let active = true;
    void ensureMonacoConfigured().then(() => {
      if (active) setMonacoReady(true);
    });
    return () => {
      active = false;
    };
  }, []);

  if (!monacoReady) {
    return (
      <div className="flex h-[380px] items-center justify-center bg-[#1E1E1E] text-xs text-content-secondary">
        Loading Monaco Editor...
      </div>
    );
  }

  return (
    <Editor
      height="380px"
      language={language}
      theme={theme}
      value={value}
      onChange={(nextVal) => onChange(nextVal ?? '')}
      options={{
        minimap: { enabled: false },
        fontSize: 13,
        fontFamily: "'JetBrains Mono', 'Fira Code', monospace",
        automaticLayout: true,
        scrollBeyondLastLine: false,
        padding: { top: 12 },
      }}
    />
  );
}
