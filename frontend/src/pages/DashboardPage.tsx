import { lazy, Suspense, useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import {
  Activity,
  Briefcase,
  Clock,
  Code2,
  DoorOpen,
  Files,
  FolderGit2,
  FolderOpen,
  Globe,
  LayoutDashboard,
  Lock,
  Pencil,
  Plus,
  Radio,
  RefreshCw,
  Search,
  Settings,
  Shield,
  SunMoon,
  Trash2,
  User,
  Users,
} from 'lucide-react';
import { Navbar } from '../components/layout/Navbar';
import {
  extractApiError,
  fetchInterviews,
  fetchInterviewSummary,
  joinInterview,
} from '../lib/api';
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
import { PanelLoader } from '../components/ui/PageLoader';
import {
  CreateProjectModal,
  CreateRoomModal,
  DeleteProjectModal,
  JoinRoomModal,
  RenameProjectModal,
} from '../components/project/ProjectModals';

const GitHubImportModal = lazy(() =>
  import('../components/github/GitHubImportModal').then((m) => ({
    default: m.GitHubImportModal,
  })),
);
const GitHubSettingsCard = lazy(() =>
  import('../components/github/GitHubSettingsCard').then((m) => ({
    default: m.GitHubSettingsCard,
  })),
);
const CreateInterviewModal = lazy(() =>
  import('../components/interview/CreateInterviewModal').then((m) => ({
    default: m.CreateInterviewModal,
  })),
);
const InterviewSummaryModal = lazy(() =>
  import('../components/interview/InterviewSummaryModal').then((m) => ({
    default: m.InterviewSummaryModal,
  })),
);
import { useAppStore } from '../store/useAppStore';
import { useAuthStore } from '../store/useAuthStore';
import { useProjectStore } from '../store/useProjectStore';
import { useRoomStore } from '../store/useRoomStore';
import type {
  InterviewReport,
  InterviewStatus,
  InterviewSummaryListItem,
  ProjectSummary,
} from '../types/api';

type DashboardTab = 'overview' | 'projects' | 'rooms' | 'interviews' | 'profile' | 'settings';

function formatRelativeTime(isoString: string): string {
  const date = new Date(isoString);
  const diffMs = Date.now() - date.getTime();
  const diffMins = Math.floor(diffMs / 60000);
  if (diffMins < 1) return 'Just now';
  if (diffMins < 60) return `${diffMins}m ago`;
  const diffHours = Math.floor(diffMins / 60);
  if (diffHours < 24) return `${diffHours}h ago`;
  return date.toLocaleDateString();
}

export function DashboardPage() {
  const navigate = useNavigate();
  const { user } = useAuthStore();
  const {
    sidebarCollapsed,
    editorTheme,
    editorFontSize,
    setEditorTheme,
    setEditorFontSize,
    health,
    healthLoading,
    refreshHealth,
  } = useAppStore();

  const {
    projects,
    projectsLoading,
    projectsError,
    searchQuery,
    setSearchQuery,
    loadProjects,
    createProject,
    updateProject,
    deleteProject,
  } = useProjectStore();

  const {
    rooms,
    loading: roomsLoading,
    loadRooms,
    createRoom,
    joinRoom,
  } = useRoomStore();

  const [searchParams] = useSearchParams();
  const initialTab = searchParams.get('tab');
  const [activeTab, setActiveTab] = useState<DashboardTab>(
    initialTab === 'settings' ||
      initialTab === 'projects' ||
      initialTab === 'rooms' ||
      initialTab === 'interviews' ||
      initialTab === 'profile'
      ? initialTab
      : 'overview',
  );
  const [roleFilter, setRoleFilter] = useState<'ALL' | 'OWNER' | 'SHARED'>('ALL');
  const [createModalOpen, setCreateModalOpen] = useState(false);
  const [createInterviewOpen, setCreateInterviewOpen] = useState(false);
  const [interviews, setInterviews] = useState<InterviewSummaryListItem[]>([]);
  const [interviewsLoading, setInterviewsLoading] = useState(false);
  const [interviewStatusFilter, setInterviewStatusFilter] = useState<'ALL' | InterviewStatus>('ALL');
  const [interviewJoinInput, setInterviewJoinInput] = useState('');
  const [interviewJoinError, setInterviewJoinError] = useState<string | null>(null);
  const [selectedInterviewReport, setSelectedInterviewReport] = useState<InterviewReport | null>(null);
  const [githubImportOpen, setGithubImportOpen] = useState(false);
  const [joinRoomModalOpen, setJoinRoomModalOpen] = useState(false);
  const [roomProject, setRoomProject] = useState<ProjectSummary | null>(null);
  const [renamingProject, setRenamingProject] = useState<ProjectSummary | null>(null);
  const [deletingProject, setDeletingProject] = useState<ProjectSummary | null>(null);

  const loadInterviews = () => {
    setInterviewsLoading(true);
    void fetchInterviews()
      .then((list) => setInterviews(list))
      .catch(() => undefined)
      .finally(() => setInterviewsLoading(false));
  };

  useEffect(() => {
    void loadProjects('');
    void loadRooms();
    loadInterviews();
    void refreshHealth();
  }, [loadProjects, loadRooms, refreshHealth]);

  const handleSearchChange = (value: string) => {
    setSearchQuery(value);
    void loadProjects(value);
  };

  const filteredProjects = useMemo(() => {
    if (roleFilter === 'OWNER') {
      return projects.filter((p) => p.currentUserRole === 'OWNER');
    }
    if (roleFilter === 'SHARED') {
      return projects.filter((p) => p.currentUserRole !== 'OWNER');
    }
    return projects;
  }, [projects, roleFilter]);

  const recentProjects = useMemo(() => projects.slice(0, 3), [projects]);

  const stats = useMemo(() => {
    const owned = projects.filter((p) => p.currentUserRole === 'OWNER').length;
    const shared = projects.length - owned;
    const totalFiles = projects.reduce((sum, p) => sum + p.fileCount, 0);
    return { total: projects.length, owned, shared, totalFiles };
  }, [projects]);

  const navItems: Array<{ id: DashboardTab; label: string; icon: typeof LayoutDashboard }> = [
    { id: 'overview', label: 'Dashboard', icon: LayoutDashboard },
    { id: 'projects', label: 'Projects', icon: FolderGit2 },
    { id: 'rooms', label: 'Coding Rooms', icon: Radio },
    { id: 'interviews', label: 'Interviews', icon: Briefcase },
    { id: 'profile', label: 'User Profile', icon: User },
    { id: 'settings', label: 'Settings', icon: Settings },
  ];

  const renderProjectCard = (project: ProjectSummary) => {
    const isOwner = project.currentUserRole === 'OWNER';
    return (
      <Card
        key={project.id}
        variant="surface"
        className="flex flex-col justify-between transition-colors hover:border-border-strong"
      >
        <CardHeader className="space-y-2">
          <div className="flex items-start justify-between gap-2">
            <div className="min-w-0">
              <CardTitle className="truncate">{project.name}</CardTitle>
              <CardDescription className="mt-1 line-clamp-2 min-h-[2.25rem]">
                {project.description || 'No description provided'}
              </CardDescription>
            </div>
            <Badge
              variant={
                project.currentUserRole === 'OWNER'
                  ? 'accent'
                  : project.currentUserRole === 'EDITOR'
                    ? 'cyan'
                    : 'default'
              }
            >
              {project.currentUserRole}
            </Badge>
          </div>
        </CardHeader>

        <CardContent className="space-y-3 text-xs">
          <div className="flex flex-wrap items-center gap-2">
            <Badge variant="default" className="font-mono uppercase">
              {project.defaultLanguage}
            </Badge>
            <span className="inline-flex items-center gap-1 text-content-secondary">
              <Users className="h-3.5 w-3.5 text-content-muted" />
              {project.memberCount}
            </span>
            <span className="inline-flex items-center gap-1 text-content-secondary">
              <Files className="h-3.5 w-3.5 text-content-muted" />
              {project.fileCount}
            </span>
            <span className="ml-auto inline-flex items-center gap-1 text-[11px] text-content-muted">
              <Clock className="h-3 w-3" />
              {formatRelativeTime(project.lastOpenedAt)}
            </span>
          </div>
        </CardContent>

        <CardFooter className="justify-between gap-2">
          <div className="flex items-center gap-1.5">
            <Button
              size="sm"
              leftIcon={<FolderOpen className="h-3.5 w-3.5" />}
              onClick={() => navigate(`/projects/${project.id}`)}
            >
              Open Project
            </Button>
            {project.currentUserRole !== 'VIEWER' && (
              <Button
                variant="secondary"
                size="sm"
                title={`Start coding room for ${project.name}`}
                aria-label={`Start Room for ${project.name}`}
                leftIcon={<Radio className="h-3.5 w-3.5 text-accent-secondary" />}
                onClick={() => setRoomProject(project)}
              >
                Start Room
              </Button>
            )}
          </div>

          {isOwner && (
            <div className="flex items-center gap-1">
              <Button
                variant="ghost"
                size="sm"
                aria-label={`Rename ${project.name}`}
                title="Rename project"
                onClick={() => setRenamingProject(project)}
              >
                <Pencil className="h-3.5 w-3.5" />
              </Button>
              <Button
                variant="ghost"
                size="sm"
                aria-label={`Delete ${project.name}`}
                title="Delete project"
                className="text-status-error hover:bg-status-error/15 hover:text-status-error"
                onClick={() => setDeletingProject(project)}
              >
                <Trash2 className="h-3.5 w-3.5" />
              </Button>
            </div>
          )}
        </CardFooter>
      </Card>
    );
  };

  return (
    <div className="flex h-screen flex-col overflow-hidden bg-canvas text-content-primary">
      <Navbar showSidebarToggle />

      <div className="flex flex-1 overflow-hidden">
        {/* 1. Sidebar Navigation */}
        <aside
          aria-label="Dashboard Sidebar"
          className={`flex flex-col justify-between border-r border-border-subtle bg-surface transition-all ${
            sidebarCollapsed ? 'w-14 items-center py-3' : 'w-60 p-3'
          }`}
        >
          <div className="space-y-5">
            <div>
              {!sidebarCollapsed && (
                <p className="px-2.5 text-[11px] font-semibold uppercase tracking-wider text-content-muted">
                  Developer Console
                </p>
              )}
              <nav className="mt-2 space-y-1">
                {navItems.map((item) => {
                  const Icon = item.icon;
                  const active = activeTab === item.id;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => setActiveTab(item.id)}
                      title={item.label}
                      className={`flex items-center gap-2.5 rounded-md transition-colors ${
                        sidebarCollapsed ? 'h-9 w-9 justify-center' : 'w-full px-2.5 py-2 text-left'
                      } text-xs font-medium ${
                        active
                          ? 'border border-accent-primary/30 bg-accent-primary/15 text-content-primary'
                          : 'border border-transparent text-content-secondary hover:bg-panel hover:text-content-primary'
                      }`}
                    >
                      <Icon
                        className={`h-4 w-4 ${active ? 'text-accent-primary' : 'text-content-muted'}`}
                      />
                      {!sidebarCollapsed && <span>{item.label}</span>}
                    </button>
                  );
                })}
                <Link
                  to="/workspace"
                  title="Workspace Shell"
                  className={`flex items-center gap-2.5 rounded-md border border-transparent text-xs font-medium text-content-secondary transition-colors hover:bg-panel hover:text-content-primary ${
                    sidebarCollapsed ? 'h-9 w-9 justify-center' : 'w-full px-2.5 py-2'
                  }`}
                >
                  <Activity className="h-4 w-4 text-content-muted" />
                  {!sidebarCollapsed && <span>Workspace Shell</span>}
                </Link>
              </nav>
            </div>

            {!sidebarCollapsed && (
              <div className="space-y-2 px-1">
                <Button
                  size="sm"
                  className="w-full"
                  leftIcon={<Plus className="h-3.5 w-3.5" />}
                  onClick={() => setCreateModalOpen(true)}
                >
                  Create Project
                </Button>
                <Button
                  variant="secondary"
                  size="sm"
                  className="w-full"
                  leftIcon={<FolderGit2 className="h-3.5 w-3.5" />}
                  onClick={() => setGithubImportOpen(true)}
                >
                  Import GitHub Repo
                </Button>
                <Button
                  variant="secondary"
                  size="sm"
                  className="w-full"
                  leftIcon={<DoorOpen className="h-3.5 w-3.5" />}
                  onClick={() => setJoinRoomModalOpen(true)}
                >
                  Join Coding Room
                </Button>
              </div>
            )}
          </div>

          {!sidebarCollapsed && user && (
            <button
              type="button"
              onClick={() => setActiveTab('profile')}
              className="flex items-center gap-2.5 rounded-md border border-border-subtle bg-canvas p-2.5 text-left transition-colors hover:border-border-strong"
            >
              <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-accent-primary/40 bg-accent-primary/15 text-xs font-semibold text-accent-primary">
                {user.fullName.slice(0, 2).toUpperCase()}
              </div>
              <div className="min-w-0">
                <p className="truncate text-xs font-medium text-content-primary">{user.fullName}</p>
                <p className="truncate font-mono text-[11px] text-content-muted">@{user.username}</p>
              </div>
            </button>
          )}
        </aside>

        {/* Main Content */}
        <main className="flex-1 overflow-y-auto p-6">
          <div className="mx-auto max-w-6xl space-y-6">
            {activeTab === 'overview' && (
              <>
                {/* 2. Welcome Section + 4. Create Project + 5. Join Coding Room */}
                <section className="rounded-panel border border-border-subtle bg-surface p-6">
                  <div className="flex flex-wrap items-center justify-between gap-4">
                    <div>
                      <div className="flex items-center gap-2">
                        <Badge variant="accent">ASTROCODE • CHILL, PILL and CODE</Badge>
                        <Badge variant={health?.status === 'UP' ? 'success' : 'warning'}>
                          {health?.status === 'UP' ? 'Live PostgreSQL Sync' : 'Checking API'}
                        </Badge>
                      </div>
                      <h1 className="mt-3 text-2xl font-semibold text-content-primary">
                        Welcome back, {user?.fullName || 'Developer'}
                      </h1>
                      <p className="mt-1 text-xs text-content-secondary">
                        Create, organize, and collaborate on multi-language coding projects in real time.
                      </p>
                    </div>

                    <div className="flex flex-wrap items-center gap-2.5">
                      <Button
                        leftIcon={<Plus className="h-4 w-4" />}
                        onClick={() => setCreateModalOpen(true)}
                      >
                        Create Project
                      </Button>
                      <Button
                        variant="secondary"
                        leftIcon={<DoorOpen className="h-4 w-4" />}
                        onClick={() => setJoinRoomModalOpen(true)}
                      >
                        Join Coding Room
                      </Button>
                    </div>
                  </div>

                  <div className="mt-6 grid grid-cols-2 gap-3 sm:grid-cols-4">
                    <div className="rounded-md border border-border-subtle bg-canvas p-3">
                      <p className="text-[11px] text-content-muted">Accessible Projects</p>
                      <p className="mt-1 font-mono text-lg font-semibold text-content-primary">
                        {stats.total}
                      </p>
                    </div>
                    <div className="rounded-md border border-border-subtle bg-canvas p-3">
                      <p className="text-[11px] text-content-muted">Owned by You</p>
                      <p className="mt-1 font-mono text-lg font-semibold text-accent-primary">
                        {stats.owned}
                      </p>
                    </div>
                    <div className="rounded-md border border-border-subtle bg-canvas p-3">
                      <p className="text-[11px] text-content-muted">Shared Collaborations</p>
                      <p className="mt-1 font-mono text-lg font-semibold text-accent-secondary">
                        {stats.shared}
                      </p>
                    </div>
                    <div className="rounded-md border border-border-subtle bg-canvas p-3">
                      <p className="text-[11px] text-content-muted">Tracked Files & Folders</p>
                      <p className="mt-1 font-mono text-lg font-semibold text-content-primary">
                        {stats.totalFiles}
                      </p>
                    </div>
                  </div>
                </section>

                {/* 3. Recent Projects */}
                <section className="space-y-3">
                  <div className="flex items-center justify-between">
                    <div>
                      <h2 className="text-sm font-semibold text-content-primary">Recent Projects</h2>
                      <p className="text-xs text-content-secondary">
                        Ordered by most recently opened workspace
                      </p>
                    </div>
                    {projects.length > 0 && (
                      <Button variant="ghost" size="sm" onClick={() => setActiveTab('projects')}>
                        View All ({projects.length})
                      </Button>
                    )}
                  </div>

                  {projectsLoading && projects.length === 0 ? (
                    <div className="rounded-panel border border-border-subtle bg-surface p-8 text-center text-xs text-content-secondary">
                      Loading your projects...
                    </div>
                  ) : recentProjects.length === 0 ? (
                    <Card variant="surface">
                      <CardContent className="flex flex-col items-center justify-center py-10 text-center">
                        <Code2 className="h-8 w-8 text-accent-primary" />
                        <p className="mt-3 text-sm font-medium text-content-primary">
                          No projects yet
                        </p>
                        <p className="mt-1 max-w-sm text-xs text-content-secondary">
                          Create your first project to unlock the hierarchical file explorer and
                          collaborator permissions.
                        </p>
                        <Button
                          size="sm"
                          className="mt-4"
                          leftIcon={<Plus className="h-3.5 w-3.5" />}
                          onClick={() => setCreateModalOpen(true)}
                        >
                          Create First Project
                        </Button>
                      </CardContent>
                    </Card>
                  ) : (
                    <div className="grid gap-4 md:grid-cols-3">
                      {recentProjects.map(renderProjectCard)}
                    </div>
                  )}
                </section>
              </>
            )}

            {(activeTab === 'overview' || activeTab === 'projects') && (
              /* 6. Project Search & 7. Project Cards */
              <section className="space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <h2 className="text-sm font-semibold text-content-primary">
                      {activeTab === 'projects' ? 'All Projects' : 'Project Directory'}
                    </h2>
                    <p className="text-xs text-content-secondary">
                      Search across owned and shared projects persisted in PostgreSQL
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <div className="w-64">
                      <Input
                        placeholder="Search projects..."
                        aria-label="Search projects"
                        value={searchQuery}
                        onChange={(e) => handleSearchChange(e.target.value)}
                        leftIcon={<Search className="h-3.5 w-3.5" />}
                      />
                    </div>
                    <div className="flex rounded-md border border-border-subtle bg-surface p-0.5 text-xs">
                      {(['ALL', 'OWNER', 'SHARED'] as const).map((filterKey) => (
                        <button
                          key={filterKey}
                          type="button"
                          onClick={() => setRoleFilter(filterKey)}
                          className={`rounded px-2.5 py-1 text-[11px] font-medium transition-colors ${
                            roleFilter === filterKey
                              ? 'bg-accent-primary text-content-primary'
                              : 'text-content-secondary hover:text-content-primary'
                          }`}
                        >
                          {filterKey === 'ALL'
                            ? 'All'
                            : filterKey === 'OWNER'
                              ? 'Owned'
                              : 'Shared'}
                        </button>
                      ))}
                    </div>
                    <Button
                      variant="secondary"
                      size="sm"
                      leftIcon={<RefreshCw className="h-3.5 w-3.5" />}
                      loading={projectsLoading}
                      onClick={() => void loadProjects(searchQuery)}
                    >
                      Refresh
                    </Button>
                  </div>
                </div>

                {projectsError && (
                  <div
                    role="alert"
                    className="rounded-md border border-status-error/40 bg-status-error/10 p-3 text-xs text-status-error"
                  >
                    {projectsError}
                  </div>
                )}

                {!projectsLoading && filteredProjects.length === 0 ? (
                  <div className="rounded-panel border border-border-subtle bg-surface p-8 text-center text-xs text-content-secondary">
                    {searchQuery
                      ? `No projects matching "${searchQuery}".`
                      : 'No projects match this filter.'}
                  </div>
                ) : (
                  <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                    {filteredProjects.map(renderProjectCard)}
                  </div>
                )}
              </section>
            )}

            {/* Coding Rooms Section */}
            {activeTab === 'rooms' && (
              <section className="space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <h2 className="text-lg font-semibold text-content-primary">Coding Rooms</h2>
                    <p className="text-xs text-content-secondary">
                      Real-time collaborative sessions, role permissions, and room chat
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    <Button
                      variant="secondary"
                      size="sm"
                      leftIcon={<DoorOpen className="h-3.5 w-3.5" />}
                      onClick={() => setJoinRoomModalOpen(true)}
                    >
                      Join by Code or Invite
                    </Button>
                    <Button
                      variant="secondary"
                      size="sm"
                      leftIcon={<RefreshCw className="h-3.5 w-3.5" />}
                      loading={roomsLoading}
                      onClick={() => void loadRooms()}
                    >
                      Refresh
                    </Button>
                  </div>
                </div>

                {rooms.length === 0 ? (
                  <div className="rounded-panel border border-border-subtle bg-surface p-8 text-center text-xs text-content-secondary">
                    <p>No coding rooms yet. Start a room from any owned/editable project card or join with a code.</p>
                  </div>
                ) : (
                  <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                    {rooms.map((room) => (
                      <Card key={room.id} variant="surface" className="flex flex-col justify-between">
                        <CardHeader className="space-y-2">
                          <div className="flex items-start justify-between gap-2">
                            <div className="min-w-0">
                              <CardTitle className="truncate">{room.name}</CardTitle>
                              <CardDescription className="mt-1 truncate font-mono text-[11px]">
                                {room.roomCode} · {room.projectName}
                              </CardDescription>
                            </div>
                            <Badge variant={room.status === 'ACTIVE' ? 'success' : 'default'}>
                              {room.status}
                            </Badge>
                          </div>
                        </CardHeader>
                        <CardContent className="flex flex-wrap items-center gap-2 text-xs">
                          <Badge variant={room.visibility === 'PRIVATE' ? 'default' : 'cyan'}>
                            {room.visibility === 'PRIVATE' ? (
                              <Lock className="h-3 w-3" />
                            ) : (
                              <Globe className="h-3 w-3" />
                            )}
                            {room.visibility}
                          </Badge>
                          <Badge variant="accent">{room.currentUserRole}</Badge>
                          <span className="ml-auto font-mono text-[11px] text-content-secondary">
                            {room.onlineCount}/{room.memberCount} online
                          </span>
                        </CardContent>
                        <CardFooter className="justify-between">
                          <Button
                            size="sm"
                            leftIcon={<Radio className="h-3.5 w-3.5" />}
                            onClick={() => navigate(`/rooms/${room.id}`)}
                          >
                            Enter Room
                          </Button>
                          <span className="text-[11px] text-content-muted">
                            {formatRelativeTime(room.updatedAt)}
                          </span>
                        </CardFooter>
                      </Card>
                    ))}
                  </div>
                )}
              </section>
            )}

            {/* Interviews Section */}
            {activeTab === 'interviews' && (
              <section className="space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <h2 className="text-lg font-semibold text-content-primary">
                      Technical Interviews
                    </h2>
                    <p className="text-xs text-content-secondary">
                      Create interview rooms, invite candidates, run code, manage timed challenges,
                      and record private interviewer evaluations.
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    <Button
                      size="sm"
                      variant="secondary"
                      loading={interviewsLoading}
                      onClick={loadInterviews}
                    >
                      Refresh
                    </Button>
                    <Button
                      size="sm"
                      leftIcon={<Plus className="h-3.5 w-3.5" />}
                      onClick={() => setCreateInterviewOpen(true)}
                    >
                      Create Interview
                    </Button>
                  </div>
                </div>

                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    const trimmed = interviewJoinInput.trim();
                    if (!trimmed) return;
                    setInterviewJoinError(null);
                    const extractedToken = trimmed.includes('/interviews/join/')
                      ? trimmed.split('/interviews/join/').pop() ?? trimmed
                      : trimmed;
                    const payload = extractedToken.toUpperCase().startsWith('INT-')
                      ? { roomCode: extractedToken.toUpperCase() }
                      : { token: extractedToken };
                    void joinInterview(payload)
                      .then((detail) => navigate(`/interviews/${detail.id}`))
                      .catch((err) => setInterviewJoinError(extractApiError(err).message));
                  }}
                  className="flex flex-wrap items-center gap-2 rounded-panel border border-border-subtle bg-surface p-3"
                >
                  <Input
                    value={interviewJoinInput}
                    onChange={(e) => setInterviewJoinInput(e.target.value)}
                    placeholder="Join by Interview Code (INT-...) or Invitation Link/Token"
                    className="min-w-[260px] flex-1"
                  />
                  <Button type="submit" size="sm" variant="secondary">
                    Join Interview
                  </Button>
                  {interviewJoinError && (
                    <span className="w-full text-xs text-status-error">{interviewJoinError}</span>
                  )}
                </form>

                <div className="flex flex-wrap items-center gap-1.5">
                  {(['ALL', 'ACTIVE', 'SCHEDULED', 'PAUSED', 'COMPLETED', 'CANCELLED'] as const).map(
                    (st) => (
                      <button
                        key={st}
                        type="button"
                        onClick={() => setInterviewStatusFilter(st)}
                        className={`rounded-md border px-2.5 py-1 text-xs font-medium transition ${
                          interviewStatusFilter === st
                            ? 'border-indigo-500/60 bg-indigo-500/15 text-indigo-300'
                            : 'border-border-subtle bg-surface text-content-secondary hover:text-content-primary'
                        }`}
                      >
                        {st}
                      </button>
                    ),
                  )}
                </div>

                {(() => {
                  const filteredInterviews =
                    interviewStatusFilter === 'ALL'
                      ? interviews
                      : interviews.filter((s) => s.status === interviewStatusFilter);
                  if (filteredInterviews.length === 0) {
                    return (
                      <Card className="p-6 text-center text-xs text-content-secondary">
                        <p>
                          {interviews.length === 0
                            ? 'No interview sessions yet. Click "Create Interview" to host one or join with a candidate code/link above.'
                            : `No ${interviewStatusFilter.toLowerCase()} interview sessions found.`}
                        </p>
                      </Card>
                    );
                  }
                  return (
                    <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
                      {filteredInterviews.map((session) => (
                        <Card key={session.id} className="flex flex-col justify-between">
                          <CardHeader className="pb-2">
                            <div className="flex items-start justify-between gap-2">
                              <div className="min-w-0">
                                <CardTitle className="truncate text-sm">{session.title}</CardTitle>
                                <CardDescription className="truncate text-xs">
                                  {session.problemTitle} &bull; {session.defaultLanguage.toUpperCase()}
                                  {session.difficulty ? ` • ${session.difficulty}` : ''}
                                </CardDescription>
                              </div>
                              <Badge
                                variant={
                                  session.status === 'ACTIVE'
                                    ? 'success'
                                    : session.status === 'PAUSED' || session.status === 'SCHEDULED'
                                      ? 'warning'
                                      : 'default'
                                }
                              >
                                {session.status}
                              </Badge>
                            </div>
                          </CardHeader>
                          <CardContent className="space-y-1.5 text-xs text-content-secondary">
                            <div className="flex items-center justify-between">
                              <span>Room Code</span>
                              <span className="font-mono text-content-primary">{session.roomCode}</span>
                            </div>
                            <div className="flex items-center justify-between">
                              <span>Your Role</span>
                              <span className="font-medium text-content-primary">
                                {session.currentUserRole}
                              </span>
                            </div>
                            <div className="flex items-center justify-between">
                              <span>Participants / Submissions</span>
                              <span>
                                {session.participantCount} / {session.submissionCount}
                              </span>
                            </div>
                            {session.scheduledAt && (
                              <div className="flex items-center justify-between text-cyan-300">
                                <span>Scheduled</span>
                                <span>{new Date(session.scheduledAt).toLocaleString()}</span>
                              </div>
                            )}
                          </CardContent>
                          <CardFooter className="flex flex-wrap items-center justify-between gap-2 pt-2">
                            <div className="flex items-center gap-1.5">
                              <Button
                                size="sm"
                                leftIcon={<Briefcase className="h-3.5 w-3.5" />}
                                onClick={() => navigate(`/interviews/${session.id}`)}
                              >
                                Open Interview
                              </Button>
                              {(session.status === 'COMPLETED' || session.status === 'CANCELLED') && (
                                <Button
                                  size="sm"
                                  variant="secondary"
                                  onClick={() => {
                                    void fetchInterviewSummary(session.id)
                                      .then(setSelectedInterviewReport)
                                      .catch((err) =>
                                        setInterviewJoinError(extractApiError(err).message),
                                      );
                                  }}
                                >
                                  View Report
                                </Button>
                              )}
                            </div>
                            <span className="text-[11px] text-content-muted">
                              {formatRelativeTime(session.createdAt)}
                            </span>
                          </CardFooter>
                        </Card>
                      ))}
                    </div>
                  );
                })()}
              </section>
            )}

            {/* 8. User Profile Section */}
            {activeTab === 'profile' && user && (
              <section className="space-y-4">
                <div className="flex items-center justify-between">
                  <div>
                    <h2 className="text-lg font-semibold text-content-primary">User Profile</h2>
                    <p className="text-xs text-content-secondary">
                      Authenticated developer identity and role assignments
                    </p>
                  </div>
                  <Link to="/profile">
                    <Button size="sm">Edit Full Profile</Button>
                  </Link>
                </div>

                <Card variant="surface">
                  <CardHeader className="flex flex-row items-center justify-between">
                    <div className="flex items-center gap-3">
                      <div className="flex h-12 w-12 items-center justify-center rounded-full border border-accent-primary/40 bg-accent-primary/15 text-sm font-semibold text-accent-primary">
                        {user.fullName.slice(0, 2).toUpperCase()}
                      </div>
                      <div>
                        <CardTitle>{user.fullName}</CardTitle>
                        <CardDescription className="font-mono">
                          @{user.username} · {user.email}
                        </CardDescription>
                      </div>
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      {user.roles.map((role) => (
                        <Badge key={role} variant="accent">
                          <Shield className="h-3 w-3" />
                          {role}
                        </Badge>
                      ))}
                    </div>
                  </CardHeader>
                  <CardContent className="grid gap-4 text-xs sm:grid-cols-2">
                    <div className="rounded-md border border-border-subtle bg-canvas p-3">
                      <p className="text-content-muted">Bio</p>
                      <p className="mt-1 text-content-primary">
                        {user.bio || 'No bio added yet.'}
                      </p>
                    </div>
                    <div className="rounded-md border border-border-subtle bg-canvas p-3">
                      <p className="text-content-muted">Account Created</p>
                      <p className="mt-1 font-mono text-content-primary">
                        {new Date(user.createdAt).toLocaleDateString()}
                      </p>
                    </div>
                  </CardContent>
                </Card>
              </section>
            )}

            {/* 9. Settings Section */}
            {activeTab === 'settings' && (
              <section className="space-y-4">
                <div>
                  <h2 className="text-lg font-semibold text-content-primary">Workspace Settings</h2>
                  <p className="text-xs text-content-secondary">
                    Configure editor preferences and inspect backend connectivity
                  </p>
                </div>

                <div className="grid gap-4 md:grid-cols-2">
                  <Card variant="surface">
                    <CardHeader>
                      <CardTitle className="flex items-center gap-2">
                        <SunMoon className="h-4 w-4 text-accent-primary" />
                        Editor Preferences
                      </CardTitle>
                      <CardDescription>
                        Applied automatically when opening project files
                      </CardDescription>
                    </CardHeader>
                    <CardContent className="space-y-4 text-xs">
                      <div className="flex items-center justify-between">
                        <div>
                          <p className="font-medium text-content-primary">Editor Theme</p>
                          <p className="text-content-muted">Monaco color scheme</p>
                        </div>
                        <div className="flex gap-1.5">
                          <Button
                            size="sm"
                            variant={editorTheme === 'vs-dark' ? 'primary' : 'secondary'}
                            onClick={() => setEditorTheme('vs-dark')}
                          >
                            Dark
                          </Button>
                          <Button
                            size="sm"
                            variant={editorTheme === 'light' ? 'primary' : 'secondary'}
                            onClick={() => setEditorTheme('light')}
                          >
                            Light
                          </Button>
                        </div>
                      </div>

                      <div className="flex items-center justify-between">
                        <div>
                          <p className="font-medium text-content-primary">Font Size</p>
                          <p className="text-content-muted">JetBrains Mono code size</p>
                        </div>
                        <select
                          aria-label="Editor font size"
                          value={editorFontSize}
                          onChange={(e) => setEditorFontSize(Number(e.target.value))}
                          className="h-8 rounded-md border border-border-subtle bg-canvas px-2.5 text-xs text-content-primary"
                        >
                          {[12, 13, 14, 15, 16, 18].map((sz) => (
                            <option key={sz} value={sz}>
                              {sz}px
                            </option>
                          ))}
                        </select>
                      </div>
                    </CardContent>
                  </Card>

                  <Card variant="surface">
                    <CardHeader>
                      <CardTitle className="flex items-center gap-2">
                        <Activity className="h-4 w-4 text-accent-secondary" />
                        Platform Connectivity
                      </CardTitle>
                      <CardDescription>Live Spring Boot & PostgreSQL diagnostics</CardDescription>
                    </CardHeader>
                    <CardContent className="space-y-3 text-xs">
                      <div className="flex justify-between border-b border-border-subtle pb-2">
                        <span className="text-content-secondary">Backend API</span>
                        <Badge variant={health?.status === 'UP' ? 'success' : 'error'}>
                          {health?.status ?? 'UNKNOWN'}
                        </Badge>
                      </div>
                      <div className="flex justify-between">
                        <span className="text-content-secondary">PostgreSQL</span>
                        <Badge variant={health?.database === 'UP' ? 'success' : 'error'}>
                          {health?.database ?? 'UNKNOWN'}
                        </Badge>
                      </div>
                    </CardContent>
                    <CardFooter>
                      <Button
                        variant="secondary"
                        size="sm"
                        loading={healthLoading}
                        onClick={() => void refreshHealth(true)}
                      >
                        Run Health Probe
                      </Button>
                    </CardFooter>
                  </Card>
                </div>

                <ErrorBoundary compact fallbackTitle="GitHub settings failed to load">
                  <Suspense fallback={<PanelLoader label="Loading GitHub settings..." />}>
                    <GitHubSettingsCard onOpenImport={() => setGithubImportOpen(true)} />
                  </Suspense>
                </ErrorBoundary>
              </section>
            )}
          </div>
        </main>
      </div>

      {/* Modals */}
      <CreateProjectModal
        open={createModalOpen}
        onClose={() => setCreateModalOpen(false)}
        onCreate={async (payload) => {
          const created = await createProject(payload);
          if (created) {
            navigate(`/projects/${created.id}`);
          }
          return created;
        }}
      />

      <RenameProjectModal
        project={renamingProject}
        onClose={() => setRenamingProject(null)}
        onRename={updateProject}
      />

      <DeleteProjectModal
        project={deletingProject}
        onClose={() => setDeletingProject(null)}
        onConfirmDelete={async (id) => {
          await deleteProject(id);
        }}
      />

      <JoinRoomModal
        open={joinRoomModalOpen}
        onClose={() => setJoinRoomModalOpen(false)}
        onJoinRoom={async (payload) => {
          const joined = await joinRoom(payload);
          navigate(`/rooms/${joined.room.id}`);
          return joined;
        }}
      />

      <CreateRoomModal
        project={roomProject}
        onClose={() => setRoomProject(null)}
        onCreateRoom={async (payload) => {
          const created = await createRoom(payload);
          navigate(`/rooms/${created.id}`);
          return created;
        }}
      />

      {githubImportOpen && (
        <Suspense fallback={null}>
          <GitHubImportModal
            open={githubImportOpen}
            onClose={() => setGithubImportOpen(false)}
            onImported={(res) => {
              setGithubImportOpen(false);
              void loadProjects('');
              navigate(`/projects/${res.project.id}`);
            }}
          />
        </Suspense>
      )}

      {createInterviewOpen && (
        <Suspense fallback={null}>
          <CreateInterviewModal
            open={createInterviewOpen}
            onClose={() => setCreateInterviewOpen(false)}
            onCreated={(detail) => {
              loadInterviews();
              navigate(`/interviews/${detail.id}`);
            }}
          />
        </Suspense>
      )}

      {selectedInterviewReport && (
        <Suspense fallback={null}>
          <InterviewSummaryModal
            report={selectedInterviewReport}
            onClose={() => setSelectedInterviewReport(null)}
          />
        </Suspense>
      )}
    </div>
  );
}
