import { useState } from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowRight,
  Bot,
  Briefcase,
  Check,
  Code2,
  FolderGit2,
  Play,
  Terminal,
  Users,
} from 'lucide-react';
import { LandingCodePreview } from '../components/ide/LandingCodePreview';
import { Navbar } from '../components/layout/Navbar';
import { BrandLogo } from '../components/ui/BrandLogo';
import { Button } from '../components/ui/Button';
import { Modal } from '../components/ui/Modal';
import { useAuthStore } from '../store/useAuthStore';

const CODE_SAMPLES: Record<'java' | 'python' | 'cpp', { filename: string; output: string; code: string }> = {
  java: {
    filename: 'TwoSumSolver.java',
    output: 'Matched indices: [0, 1]  (24ms)',
    code: `import java.util.*;

public class TwoSumSolver {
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
    filename: 'two_sum.py',
    output: 'Matched indices: [0, 1]  (18ms)',
    code: `from typing import List

def two_sum(nums: List[int], target: int) -> List[int]:
    seen: dict[int, int] = {}
    for index, value in enumerate(nums):
        complement = target - value
        if complement in seen:
            return [seen[complement], index]
        seen[value] = index
    return []`,
  },
  cpp: {
    filename: 'solver.cpp',
    output: 'Matched indices: [0, 1]  (12ms)',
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

const CORE_CAPABILITIES = [
  {
    icon: Code2,
    title: 'Intelligent coding workspace',
    description:
      'Edit multi-file repositories with instant language switching, integrated code execution, version snapshots, and GitHub synchronization.',
  },
  {
    icon: Users,
    title: 'Real-time collaboration',
    description:
      'Work together in coding rooms with live cursors, shared file trees, inline team chat, and built-in audio, video, and screen sharing.',
  },
  {
    icon: Bot,
    title: 'AI coding assistant',
    description:
      'Explain complex functions, catch subtle edge-case bugs, generate targeted unit tests, and analyze complexity directly in context.',
  },
  {
    icon: Briefcase,
    title: 'Technical interviews',
    description:
      'Host structured coding interviews with synchronized timers, automated public and hidden test cases, private interviewer notes, and exportable reports.',
  },
];

const WORKFLOW_STEPS = [
  {
    step: '01',
    icon: FolderGit2,
    title: 'Create or import a project',
    description:
      'Start cleanly from a template or bring in an existing GitHub repository with full directory structure preserved.',
  },
  {
    step: '02',
    icon: Users,
    title: 'Collaborate in real time',
    description:
      'Open a coding room or interview link to co-edit files, run code together, and talk over voice, video, or chat.',
  },
  {
    step: '03',
    icon: Check,
    title: 'Review, ship, or evaluate',
    description:
      'Compare version snapshots, push commits directly to GitHub, or complete structured interview rubrics and reports.',
  },
];

type FooterDocKey = 'docs' | 'support' | 'privacy' | null;

export function LandingPage() {
  const [lang, setLang] = useState<'java' | 'python' | 'cpp'>('java');
  const [footerModal, setFooterModal] = useState<FooterDocKey>(null);
  const isAuthenticated = useAuthStore((state) => state.isAuthenticated);

  return (
    <div className="flex min-h-screen flex-col bg-canvas text-content-primary">
      <Navbar />

      <main className="flex-1">
        {/* Hero */}
        <section className="relative overflow-hidden border-b border-border-subtle">
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-x-0 top-0 h-80 bg-[radial-gradient(ellipse_at_top,rgba(99,102,241,0.12),transparent_68%)]"
          />

          <div className="relative mx-auto grid max-w-6xl gap-12 px-6 py-16 lg:grid-cols-12 lg:items-center lg:py-24">
            <div className="space-y-6 lg:col-span-5">
              <div className="inline-flex items-center gap-2 rounded-full border border-border-subtle bg-surface px-3 py-1 text-[11px] font-medium text-content-secondary">
                <span className="h-1.5 w-1.5 rounded-full bg-accent-primary" />
                <span>CHILL, PILL and CODE</span>
              </div>

              <h1 className="text-3xl font-semibold tracking-tight text-content-primary sm:text-5xl sm:leading-[1.1]">
                Code together.
                <br />
                Build smarter.
              </h1>

              <p className="max-w-md text-sm leading-relaxed text-content-secondary sm:text-base">
                An AI-powered collaborative coding workspace for developers, teams and technical
                interviews.
              </p>

              <div className="flex flex-wrap items-center gap-3 pt-1">
                <Link to={isAuthenticated ? '/dashboard' : '/register'}>
                  <Button size="lg" rightIcon={<ArrowRight className="h-4 w-4" />}>
                    {isAuthenticated ? 'Open workspace' : 'Get started'}
                  </Button>
                </Link>
                <a href="#how-it-works">
                  <Button variant="secondary" size="lg">
                    How it works
                  </Button>
                </a>
              </div>
            </div>

            {/* Authentic Workspace Preview */}
            <div className="lg:col-span-7">
              <div className="overflow-hidden rounded-panel border border-border-strong bg-surface shadow-modal">
                <div className="flex items-center justify-between gap-2 border-b border-border-subtle bg-panel px-4 py-2.5">
                  <div className="flex min-w-0 items-center gap-2.5">
                    <div className="flex shrink-0 items-center gap-1.5">
                      <span className="h-2.5 w-2.5 rounded-full bg-border-strong" />
                      <span className="h-2.5 w-2.5 rounded-full bg-border-strong" />
                      <span className="h-2.5 w-2.5 rounded-full bg-border-strong" />
                    </div>
                    <span className="ml-1 truncate font-mono text-xs text-content-secondary">
                      {CODE_SAMPLES[lang].filename}
                    </span>
                  </div>

                  <div className="flex items-center gap-2">
                    <span className="hidden items-center gap-1.5 rounded-full border border-status-success/30 bg-status-success/10 px-2 py-0.5 text-[10px] font-medium text-status-success sm:inline-flex">
                      <span className="h-1.5 w-1.5 rounded-full bg-status-success" />
                      2 editing live
                    </span>

                    <div className="flex items-center gap-1 rounded-md border border-border-subtle bg-canvas p-0.5">
                      {(['java', 'python', 'cpp'] as const).map((item) => (
                        <button
                          key={item}
                          type="button"
                          onClick={() => setLang(item)}
                          className={`rounded px-2 py-0.5 font-mono text-[11px] uppercase transition-colors ${
                            lang === item
                              ? 'bg-accent-primary text-white'
                              : 'text-content-muted hover:text-content-primary'
                          }`}
                        >
                          {item}
                        </button>
                      ))}
                    </div>
                  </div>
                </div>

                <div className="grid md:grid-cols-[155px_1fr]">
                  <div className="hidden border-r border-border-subtle bg-surface/60 p-3 text-[11px] text-content-secondary md:block">
                    <p className="mb-2 text-[10px] font-semibold uppercase tracking-wider text-content-muted">
                      Project Files
                    </p>
                    <ul className="space-y-1 font-mono">
                      <li className="rounded bg-panel px-2 py-1 text-content-primary">
                        {CODE_SAMPLES[lang].filename}
                      </li>
                      <li className="px-2 py-1 text-content-muted">README.md</li>
                      <li className="px-2 py-1 text-content-muted">tests/edge_cases</li>
                    </ul>
                    <div className="mt-6 rounded-md border border-border-subtle bg-canvas p-2.5">
                      <p className="flex items-center gap-1.5 text-[10px] font-medium text-accent-primary">
                        <Bot className="h-3 w-3" />
                        AI Assistant
                      </p>
                      <p className="mt-1 text-[11px] leading-snug text-content-secondary">
                        Hash map lookup reduces time complexity to O(n).
                      </p>
                    </div>
                  </div>

                  <div className="min-w-0 overflow-x-auto">
                    <LandingCodePreview code={CODE_SAMPLES[lang].code} language={lang} />
                  </div>
                </div>

                <div className="flex items-center justify-between border-t border-border-subtle bg-panel px-4 py-2 font-mono text-[11px] text-content-secondary">
                  <span className="inline-flex items-center gap-2">
                    <Terminal className="h-3.5 w-3.5 text-status-success" />
                    <span>{CODE_SAMPLES[lang].output}</span>
                  </span>
                  <span className="inline-flex items-center gap-1 text-[10px] text-content-muted">
                    <Play className="h-3 w-3" />
                    Ready
                  </span>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* Four Core Capabilities */}
        <section id="features" className="mx-auto max-w-6xl px-6 py-16">
          <div className="max-w-xl">
            <p className="text-xs font-medium uppercase tracking-wider text-accent-primary">
              Capabilities
            </p>
            <h2 className="mt-2 text-2xl font-semibold tracking-tight text-content-primary">
              Everything required to write, review, and evaluate code together.
            </h2>
          </div>

          <div className="mt-10 grid gap-5 sm:grid-cols-2">
            {CORE_CAPABILITIES.map((cap) => {
              const Icon = cap.icon;
              return (
                <div
                  key={cap.title}
                  className="rounded-panel border border-border-subtle bg-surface p-6 transition-colors hover:border-border-strong"
                >
                  <div className="flex h-9 w-9 items-center justify-center rounded-lg border border-border-subtle bg-panel text-accent-primary">
                    <Icon className="h-4 w-4" />
                  </div>
                  <h3 className="mt-4 text-sm font-semibold text-content-primary">{cap.title}</h3>
                  <p className="mt-2 text-xs leading-relaxed text-content-secondary sm:text-sm">
                    {cap.description}
                  </p>
                </div>
              );
            })}
          </div>
        </section>

        {/* How it works */}
        <section id="how-it-works" className="border-t border-border-subtle bg-surface/50">
          <div className="mx-auto max-w-6xl px-6 py-16">
            <div className="max-w-xl">
              <p className="text-xs font-medium uppercase tracking-wider text-accent-primary">
                Workflow
              </p>
              <h2 className="mt-2 text-2xl font-semibold tracking-tight text-content-primary">
                From first line to final review in minutes.
              </h2>
            </div>

            <div className="mt-10 grid gap-6 md:grid-cols-3">
              {WORKFLOW_STEPS.map((item) => {
                const Icon = item.icon;
                return (
                  <div
                    key={item.step}
                    className="rounded-panel border border-border-subtle bg-surface p-6"
                  >
                    <div className="flex items-center justify-between">
                      <span className="font-mono text-xs font-semibold text-accent-primary">
                        {item.step}
                      </span>
                      <Icon className="h-4 w-4 text-content-muted" />
                    </div>
                    <h3 className="mt-4 text-sm font-semibold text-content-primary">
                      {item.title}
                    </h3>
                    <p className="mt-2 text-xs leading-relaxed text-content-secondary">
                      {item.description}
                    </p>
                  </div>
                );
              })}
            </div>
          </div>
        </section>
      </main>

      <footer className="border-t border-border-subtle bg-surface">
        <div className="mx-auto flex max-w-6xl flex-col items-start justify-between gap-4 px-6 py-6 sm:flex-row sm:items-center">
          <BrandLogo size="sm" showTagline />
          <div className="flex flex-wrap items-center gap-5 text-xs text-content-secondary">
            <a href="#features" className="hover:text-content-primary">
              Features
            </a>
            <a href="#how-it-works" className="hover:text-content-primary">
              How it works
            </a>
            <button
              type="button"
              onClick={() => setFooterModal('docs')}
              className="hover:text-content-primary"
            >
              Documentation
            </button>
            <button
              type="button"
              onClick={() => setFooterModal('support')}
              className="hover:text-content-primary"
            >
              Support
            </button>
            <button
              type="button"
              onClick={() => setFooterModal('privacy')}
              className="hover:text-content-primary"
            >
              Privacy
            </button>
          </div>
        </div>
      </footer>

      <Modal
        open={footerModal !== null}
        onClose={() => setFooterModal(null)}
        title={
          footerModal === 'docs'
            ? 'ASTROCODE Documentation'
            : footerModal === 'support'
              ? 'Workspace Support'
              : 'Privacy & Access Controls'
        }
      >
        {footerModal === 'docs' && (
          <div className="space-y-2.5 text-xs leading-relaxed text-content-secondary">
            <p>
              Sign in to access your Dashboard, create or import projects from GitHub, start live
              coding rooms, or schedule technical interview sessions.
            </p>
            <p className="font-mono text-content-primary">
              Keyboard shortcuts in editor: Ctrl+S (Save), Ctrl+F (Find), Shift+Alt+F (Format),
              Ctrl+B (Explorer), Ctrl+` (Bottom panel).
            </p>
          </div>
        )}
        {footerModal === 'support' && (
          <div className="space-y-2 text-xs leading-relaxed text-content-secondary">
            <p>
              Need help with repository permissions, invitation links, or interview sessions? Check
              your account settings or sign in to manage active rooms and GitHub connections.
            </p>
          </div>
        )}
        {footerModal === 'privacy' && (
          <div className="space-y-2 text-xs leading-relaxed text-content-secondary">
            <p>
              Project access, coding rooms, private interviewer notes, and hidden assessment test
              cases are strictly enforced per authenticated user role. Session credentials never
              expose private integration tokens to the browser.
            </p>
          </div>
        )}
      </Modal>
    </div>
  );
}
