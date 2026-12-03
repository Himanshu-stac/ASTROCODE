import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import Editor from '@monaco-editor/react';
import {
  ArrowRight,
  Bot,
  CheckCircle2,
  Code2,
  Database,
  GitBranch,
  History,
  Play,
  Server,
  Shield,
  Users,
  Video,
  XCircle,
} from 'lucide-react';
import { Navbar } from '../components/layout/Navbar';
import { Badge } from '../components/ui/Badge';
import { Button } from '../components/ui/Button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '../components/ui/Card';
import { useAppStore } from '../store/useAppStore';
import { useAuthStore } from '../store/useAuthStore';

const CODE_SAMPLES: Record<'java' | 'python' | 'cpp', { filename: string; code: string }> = {
  java: {
    filename: 'CollaborativeSolver.java',
    code: `import java.util.*;

public class CollaborativeSolver {
    public static int[] twoSum(int[] nums, int target) {
        Map<Integer, Integer> seen = new HashMap<>();
        for (int i = 0; i < nums.length; i++) {
            int complement = target - nums[i];
            if (seen.containsKey(complement)) {
                return new int[] { seen.get(complement), i };
            }
            seen.put(nums[i], i);
        }
        return new int[0];
    }
}`,
  },
  python: {
    filename: 'sync_engine.py',
    code: `from typing import List

def two_sum(nums: List[int], target: int) -> List[int]:
    seen: dict[int, int] = {}
    for index, value in enumerate(nums):
        complement = target - value
        if complement in seen:
            return [seen[complement], index]
        seen[value] = index
    return []
`,
  },
  cpp: {
    filename: 'main.cpp',
    code: `#include <unordered_map>
#include <vector>

std::vector<int> twoSum(const std::vector<int>& nums, int target) {
    std::unordered_map<int, int> seen;
    for (int i = 0; i < static_cast<int>(nums.size()); ++i) {
        int complement = target - nums[i];
        if (auto it = seen.find(complement); it != seen.end()) {
            return {it->second, i};
        }
        seen[nums[i]] = i;
    }
    return {};
}`,
  },
};

const capabilities = [
  {
    icon: Code2,
    title: 'CRDT Collaborative Editor',
    desc: 'Monaco Editor paired with Yjs conflict-free synchronization, live cursors, and collaborator presence.',
  },
  {
    icon: Play,
    title: 'OnlineCompiler.io Code Execution',
    desc: 'Run Java, Python, C, and C++ reliably through backend-mediated OnlineCompiler.io execution with resource bounds.',
  },
  {
    icon: Video,
    title: 'WebRTC Audio, Video & Chat',
    desc: 'Low-latency peer calls, screen sharing, and persistent room chat routed via Spring WebSocket signaling.',
  },
  {
    icon: Bot,
    title: 'Backend-Mediated AI Assistant',
    desc: 'Context-aware explanations, complexity analysis, bug hunting, and test generation with configurable LLMs.',
  },
  {
    icon: GitBranch,
    title: 'GitHub OAuth & Sync',
    desc: 'Import repositories, browse branches, and commit/push changes without exposing tokens to the browser.',
  },
  {
    icon: History,
    title: 'Version Checkpoints & Interviews',
    desc: 'Debounced snapshots with diff/restore alongside dedicated technical interview rooms with timers & private notes.',
  },
];

export function LandingPage() {
  const [lang, setLang] = useState<'java' | 'python' | 'cpp'>('java');
  const { health, healthLoading, healthError, refreshHealth } = useAppStore();
  const { isAuthenticated } = useAuthStore();

  useEffect(() => {
    void refreshHealth();
  }, [refreshHealth]);

  const isHealthy = health?.status === 'UP' && health?.database === 'UP';

  return (
    <div className="min-h-screen bg-canvas text-content-primary">
      <Navbar />

      <main className="mx-auto max-w-6xl px-6 py-12 space-y-14">
        {/* Hero */}
        <section className="grid gap-10 lg:grid-cols-12 lg:items-center">
          <div className="space-y-6 lg:col-span-6">
            <div className="flex items-center gap-2">
              <Badge variant="accent">ASTROCODE • CHILL, PILL and CODE</Badge>
              <Badge variant="cyan">Java + Spring Boot + React + Yjs</Badge>
            </div>

            <h1 className="text-3xl font-semibold tracking-tight text-content-primary sm:text-4xl">
              Real-time collaborative coding engineered for teams and technical interviews.
            </h1>

            <p className="text-sm leading-relaxed text-content-secondary sm:text-base">
              ASTROCODE unifies Monaco editing, CRDT conflict resolution, OnlineCompiler.io code execution,
              WebRTC calls, GitHub sync, version checkpoints, and AI assistance inside one cohesive
              browser workspace.
            </p>

            <div className="flex flex-wrap items-center gap-3">
              <Link to={isAuthenticated ? '/dashboard' : '/register'}>
                <Button size="lg" rightIcon={<ArrowRight className="h-4 w-4" />}>
                  {isAuthenticated ? 'Open Dashboard' : 'Create Developer Account'}
                </Button>
              </Link>
              <Link to={isAuthenticated ? '/profile' : '/login'}>
                <Button variant="secondary" size="lg">
                  {isAuthenticated ? 'View Profile' : 'Sign In'}
                </Button>
              </Link>
            </div>

            {/* Live Environment Connectivity Strip */}
            <div className="grid grid-cols-2 gap-3 pt-2">
              <div className="flex items-center gap-2.5 rounded-panel border border-border-subtle bg-surface px-3.5 py-2.5">
                <Server className="h-4 w-4 text-accent-secondary" />
                <div className="min-w-0">
                  <p className="text-[11px] text-content-muted">Spring Boot API</p>
                  <p className="flex items-center gap-1.5 text-xs font-medium text-content-primary">
                    {isHealthy ? (
                      <>
                        <CheckCircle2 className="h-3.5 w-3.5 text-status-success" />
                        <span>{health.status} ({health.version})</span>
                      </>
                    ) : (
                      <>
                        <XCircle className="h-3.5 w-3.5 text-status-error" />
                        <span>{healthLoading ? 'Checking...' : 'Unavailable'}</span>
                      </>
                    )}
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-2.5 rounded-panel border border-border-subtle bg-surface px-3.5 py-2.5">
                <Database className="h-4 w-4 text-accent-primary" />
                <div className="min-w-0">
                  <p className="text-[11px] text-content-muted">PostgreSQL + Flyway</p>
                  <p className="flex items-center gap-1.5 text-xs font-medium text-content-primary">
                    {health?.database === 'UP' ? (
                      <>
                        <CheckCircle2 className="h-3.5 w-3.5 text-status-success" />
                        <span>Connected (UP)</span>
                      </>
                    ) : (
                      <>
                        <XCircle className="h-3.5 w-3.5 text-status-error" />
                        <span>{healthError ? 'Disconnected' : 'Checking...'}</span>
                      </>
                    )}
                  </p>
                </div>
              </div>
            </div>
          </div>

          {/* Interactive IDE Preview */}
          <div className="lg:col-span-6">
            <Card variant="surface" className="overflow-hidden border-border-strong">
              <div className="flex items-center justify-between border-b border-border-subtle bg-panel px-4 py-2.5">
                <div className="flex items-center gap-2">
                  <span className="h-2.5 w-2.5 rounded-full bg-status-error/70" />
                  <span className="h-2.5 w-2.5 rounded-full bg-status-warning/70" />
                  <span className="h-2.5 w-2.5 rounded-full bg-status-success/70" />
                  <span className="ml-2 font-mono text-xs text-content-secondary">
                    {CODE_SAMPLES[lang].filename}
                  </span>
                </div>

                <div className="flex items-center gap-1">
                  {(['java', 'python', 'cpp'] as const).map((item) => (
                    <button
                      key={item}
                      type="button"
                      onClick={() => setLang(item)}
                      className={`rounded px-2 py-0.5 font-mono text-[11px] uppercase transition-colors ${
                        lang === item
                          ? 'bg-accent-primary/20 text-accent-primary border border-accent-primary/40'
                          : 'text-content-muted hover:text-content-primary'
                      }`}
                    >
                      {item}
                    </button>
                  ))}
                </div>
              </div>

              <div className="h-72 bg-[#1E1E1E]">
                <Editor
                  height="100%"
                  language={lang === 'cpp' ? 'cpp' : lang}
                  theme="vs-dark"
                  value={CODE_SAMPLES[lang].code}
                  options={{
                    readOnly: true,
                    minimap: { enabled: false },
                    fontSize: 13,
                    fontFamily: "'JetBrains Mono', monospace",
                    scrollBeyondLastLine: false,
                    padding: { top: 12 },
                  }}
                />
              </div>
            </Card>
          </div>
        </section>

        {/* Capabilities Grid */}
        <section className="space-y-5">
          <div className="flex items-center justify-between">
            <div>
              <h2 className="text-lg font-semibold text-content-primary">Platform Architecture</h2>
              <p className="text-xs text-content-secondary">
                Modular Spring Boot services paired with real-time CRDT and WebRTC infrastructure.
              </p>
            </div>
            <div className="hidden items-center gap-3 text-xs text-content-muted sm:flex">
              <span className="inline-flex items-center gap-1">
                <Shield className="h-3.5 w-3.5 text-accent-secondary" />
                Zero client-side secrets
              </span>
              <span className="inline-flex items-center gap-1">
                <Users className="h-3.5 w-3.5 text-accent-primary" />
                Room ACL enforcement
              </span>
            </div>
          </div>

          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {capabilities.map((cap) => {
              const Icon = cap.icon;
              return (
                <Card key={cap.title}>
                  <CardHeader>
                    <div className="flex items-center gap-2.5">
                      <div className="flex h-7 w-7 items-center justify-center rounded-md border border-border-strong bg-surface text-accent-primary">
                        <Icon className="h-4 w-4" />
                      </div>
                      <CardTitle>{cap.title}</CardTitle>
                    </div>
                  </CardHeader>
                  <CardContent>
                    <CardDescription className="text-xs leading-relaxed">
                      {cap.desc}
                    </CardDescription>
                  </CardContent>
                </Card>
              );
            })}
          </div>
        </section>
      </main>

      <footer className="border-t border-border-subtle bg-surface px-6 py-4 text-center text-xs text-content-muted">
        <span className="font-semibold text-content-secondary">ASTROCODE</span> — &quot;CHILL, PILL and CODE&quot;
      </footer>
    </div>
  );
}
