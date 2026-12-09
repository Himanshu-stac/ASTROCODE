import { lazy, Suspense, useEffect, useState } from 'react';
import {
  CheckCircle2,
  Database,
  RefreshCw,
  Server,
  SunMoon,
  Terminal,
  XCircle,
} from 'lucide-react';
import { AppShell } from '../components/layout/AppShell';
import type { WorkspaceSection } from '../components/layout/Sidebar';
import { Badge } from '../components/ui/Badge';
import { Button } from '../components/ui/Button';
import {
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from '../components/ui/Card';
import { ErrorBoundary } from '../components/ui/ErrorBoundary';
import { Input } from '../components/ui/Input';
import { Modal } from '../components/ui/Modal';
import { PanelLoader } from '../components/ui/PageLoader';
import { useShallow } from 'zustand/react/shallow';
import { useAppStore } from '../store/useAppStore';

const SandboxMonacoEditor = lazy(() =>
  import('../components/ide/SandboxMonacoEditor').then((m) => ({
    default: m.SandboxMonacoEditor,
  })),
);

const SANDBOX_TEMPLATES: Record<'java' | 'python' | 'c' | 'cpp', string> = {
  java: `public class Main {\n    public static void main(String[] args) {\n        System.out.println("ASTROCODE Workspace Ready");\n    }\n}\n`,
  python: `def main():\n    print("ASTROCODE Workspace Ready")\n\nif __name__ == "__main__":\n    main()\n`,
  c: `#include <stdio.h>\n\nint main(void) {\n    printf("ASTROCODE Workspace Ready\\n");\n    return 0;\n}\n`,
  cpp: `#include <iostream>\n\nint main() {\n    std::cout << "ASTROCODE Workspace Ready" << std::endl;\n    return 0;\n}\n`,
};

export function WorkspaceShellPage() {
  const [section, setSection] = useState<WorkspaceSection>('diagnostics');
  const [language, setLanguage] = useState<'java' | 'python' | 'c' | 'cpp'>('java');
  const [code, setCode] = useState<string>(SANDBOX_TEMPLATES.java);
  const [modalOpen, setModalOpen] = useState(false);
  const [sampleInput, setSampleInput] = useState('astrocode-core');

  const {
    health,
    healthLoading,
    healthError,
    refreshHealth,
    editorTheme,
    toggleEditorTheme,
  } = useAppStore(
    useShallow((state) => ({
      health: state.health,
      healthLoading: state.healthLoading,
      healthError: state.healthError,
      refreshHealth: state.refreshHealth,
      editorTheme: state.editorTheme,
      toggleEditorTheme: state.toggleEditorTheme,
    })),
  );

  useEffect(() => {
    void refreshHealth();
  }, [refreshHealth]);

  const handleLanguageChange = (nextLang: 'java' | 'python' | 'c' | 'cpp') => {
    setLanguage(nextLang);
    setCode(SANDBOX_TEMPLATES[nextLang]);
  };

  return (
    <AppShell activeSection={section} onSelectSection={setSection}>
      <div className="mx-auto max-w-5xl space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="text-xl font-semibold text-content-primary">
              {section === 'diagnostics' && 'System Health & Connectivity'}
              {section === 'editor' && 'Monaco Editor Sandbox'}
              {section === 'design-system' && 'ASTROCODE UI Design System'}
            </h1>
            <p className="mt-1 text-xs text-content-secondary">
              Phase 1 verification shell for backend connectivity, Monaco rendering, and reusable UI primitives.
            </p>
          </div>

          <Button
            variant="secondary"
            size="sm"
            loading={healthLoading}
            leftIcon={<RefreshCw className="h-3.5 w-3.5" />}
            onClick={() => void refreshHealth(true)}
          >
            Run Health Check
          </Button>
        </div>

        {section === 'diagnostics' && (
          <div className="grid gap-4 md:grid-cols-2">
            <Card>
              <CardHeader className="flex flex-row items-center justify-between">
                <div>
                  <CardTitle className="flex items-center gap-2">
                    <Server className="h-4 w-4 text-accent-secondary" />
                    Spring Boot Backend
                  </CardTitle>
                  <CardDescription>GET /api/health via Axios client</CardDescription>
                </div>
                <Badge variant={health?.status === 'UP' ? 'success' : 'error'}>
                  {health?.status ?? (healthLoading ? 'CHECKING' : 'OFFLINE')}
                </Badge>
              </CardHeader>
              <CardContent className="space-y-3 text-xs">
                <div className="flex justify-between border-b border-border-subtle pb-2">
                  <span className="text-content-secondary">Service</span>
                  <span className="font-mono text-content-primary">
                    {health?.service ?? 'astrocode-backend'}
                  </span>
                </div>
                <div className="flex justify-between border-b border-border-subtle pb-2">
                  <span className="text-content-secondary">Version</span>
                  <span className="font-mono text-content-primary">
                    {health?.version ?? '—'}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-content-secondary">Timestamp</span>
                  <span className="font-mono text-content-primary">
                    {health?.timestamp ?? '—'}
                  </span>
                </div>
                {healthError && (
                  <p className="rounded-md border border-status-error/30 bg-status-error/10 p-2.5 text-status-error">
                    {healthError}
                  </p>
                )}
              </CardContent>
            </Card>

            <Card>
              <CardHeader className="flex flex-row items-center justify-between">
                <div>
                  <CardTitle className="flex items-center gap-2">
                    <Database className="h-4 w-4 text-accent-primary" />
                    PostgreSQL + Flyway
                  </CardTitle>
                  <CardDescription>Verified via SELECT 1 probe</CardDescription>
                </div>
                <Badge variant={health?.database === 'UP' ? 'success' : 'error'}>
                  {health?.database ?? (healthLoading ? 'CHECKING' : 'DOWN')}
                </Badge>
              </CardHeader>
              <CardContent className="space-y-3 text-xs">
                <div className="flex items-center gap-2">
                  {health?.database === 'UP' ? (
                    <CheckCircle2 className="h-4 w-4 text-status-success" />
                  ) : (
                    <XCircle className="h-4 w-4 text-status-error" />
                  )}
                  <span className="text-content-primary">
                    {health?.database === 'UP'
                      ? 'PostgreSQL connection pool and Flyway baseline verified.'
                      : 'Database not reachable from backend.'}
                  </span>
                </div>
                <p className="rounded-md border border-border-subtle bg-canvas p-3 font-mono text-[11px] text-content-secondary">
                  Migration: V1__init_baseline.sql (system_metadata + pgcrypto)
                </p>
              </CardContent>
            </Card>
          </div>
        )}

        {section === 'editor' && (
          <Card variant="surface" className="overflow-hidden">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border-subtle bg-panel px-4 py-2.5">
              <div className="flex items-center gap-2">
                {(['java', 'python', 'c', 'cpp'] as const).map((langOption) => (
                  <button
                    key={langOption}
                    type="button"
                    onClick={() => handleLanguageChange(langOption)}
                    className={`rounded-md px-2.5 py-1 font-mono text-xs uppercase transition-colors ${
                      language === langOption
                        ? 'bg-accent-primary text-content-primary'
                        : 'bg-surface text-content-secondary hover:text-content-primary'
                    }`}
                  >
                    {langOption}
                  </button>
                ))}
              </div>

              <Button
                variant="ghost"
                size="sm"
                leftIcon={<SunMoon className="h-3.5 w-3.5" />}
                onClick={toggleEditorTheme}
              >
                Theme: {editorTheme === 'vs-dark' ? 'Dark' : 'Light'}
              </Button>
            </div>

            <div className="h-[420px]">
              <ErrorBoundary compact fallbackTitle="Monaco sandbox failed to load">
                <Suspense fallback={<PanelLoader label="Loading Monaco Editor..." />}>
                  <SandboxMonacoEditor
                    language={language === 'c' || language === 'cpp' ? 'cpp' : language}
                    theme={editorTheme}
                    value={code}
                    onChange={setCode}
                  />
                </Suspense>
              </ErrorBoundary>
            </div>

            <div className="border-t border-border-subtle bg-surface px-4 py-3">
              <div className="flex items-center gap-2 text-xs text-content-secondary">
                <Terminal className="h-3.5 w-3.5 text-accent-secondary" />
                <span>Output Terminal (Powered by OnlineCompiler.io)</span>
              </div>
            </div>
          </Card>
        )}

        {section === 'design-system' && (
          <div className="space-y-6">
            <Card>
              <CardHeader>
                <CardTitle>Buttons & Badges</CardTitle>
                <CardDescription>
                  Consistent dark developer palette (#0B0F19 canvas, #111827 surface, #151D2B panel, #6366F1 indigo).
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-4">
                <div className="flex flex-wrap items-center gap-2.5">
                  <Button variant="primary">Primary Action</Button>
                  <Button variant="secondary">Secondary Action</Button>
                  <Button variant="ghost">Ghost Action</Button>
                  <Button variant="danger">Danger Action</Button>
                  <Button loading>Loading</Button>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <Badge variant="default">Default</Badge>
                  <Badge variant="accent">Primary Accent</Badge>
                  <Badge variant="cyan">Secondary Cyan</Badge>
                  <Badge variant="success">Healthy</Badge>
                  <Badge variant="warning">Syncing</Badge>
                  <Badge variant="error">Failed</Badge>
                </div>
              </CardContent>
            </Card>

            <Card>
              <CardHeader>
                <CardTitle>Inputs & Modal</CardTitle>
                <CardDescription>Form primitives and accessible dialog overlay.</CardDescription>
              </CardHeader>
              <CardContent className="grid gap-4 sm:grid-cols-2">
                <Input
                  label="Workspace Slug"
                  value={sampleInput}
                  onChange={(e) => setSampleInput(e.target.value)}
                  hint="Lowercase alphanumeric identifier"
                />
                <Input
                  label="Validation Error State"
                  defaultValue="invalid space"
                  error="Slug cannot contain spaces"
                />
              </CardContent>
              <CardFooter>
                <Button variant="secondary" onClick={() => setModalOpen(true)}>
                  Open Sample Modal
                </Button>
              </CardFooter>
            </Card>

            <Modal
              open={modalOpen}
              onClose={() => setModalOpen(false)}
              title="Design System Modal"
              description="Supports backdrop click and Escape key dismissal."
              footer={
                <>
                  <Button variant="ghost" onClick={() => setModalOpen(false)}>
                    Cancel
                  </Button>
                  <Button onClick={() => setModalOpen(false)}>Confirm</Button>
                </>
              }
            >
              <p className="text-xs leading-relaxed text-content-secondary">
                Current workspace slug preview:{' '}
                <span className="font-mono text-content-primary">{sampleInput}</span>
              </p>
            </Modal>
          </div>
        )}
      </div>
    </AppShell>
  );
}
