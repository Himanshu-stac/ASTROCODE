import { lazy, Suspense, useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import {
  Activity,
  Bell,
  Briefcase,
  Clock,
  Code2,
  DoorOpen,
  Files,
  FolderGit2,
  FolderOpen,
  HelpCircle,
  LayoutDashboard,
  LayoutGrid,
  List,
  LogOut,
  Mail,
  Moon,
  MoreHorizontal,
  PanelLeft,
  Pencil,
  Plug,
  Plus,
  Radio,
  RefreshCw,
  Search,
  Settings,
  Shield,
  Sun,
  SunMoon,
  Trash2,
  Users,
  X,
} from 'lucide-react';
import {
  ActivityFeedView,
  HelpReferenceView,
} from '../components/dashboard/ActivityAndHelpViews';
import {
  CreateProjectModal,
  CreateRoomModal,
  DeleteProjectModal,
  JoinRoomModal,
  RenameProjectModal,
} from '../components/project/ProjectModals';
import { Badge } from '../components/ui/Badge';
import { BrandLogo } from '../components/ui/BrandLogo';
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
  extractApiError,
  fetchGitHubStatus,
  fetchInterviews,
  fetchInterviewSummary,
  joinInterview,
} from '../lib/api';
import { useAppStore } from '../store/useAppStore';
import { NotificationBell } from '../components/notification/NotificationBell';
import { NotificationsView } from '../components/notification/NotificationsView';
import { InvitationsView } from '../components/invitation/InvitationsView';
import { useNotificationStore } from '../store/useNotificationStore';
import { useAuthStore } from '../store/useAuthStore';
import { useProjectStore } from '../store/useProjectStore';
import { useRoomStore } from '../store/useRoomStore';
import type {
  GitHubStatus,
  InterviewReport,
  InterviewStatus,
  InterviewSummaryListItem,
  ProjectSummary,
} from '../types/api';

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

type DashboardTab =
  | 'overview'
  | 'projects'
  | 'rooms'
  | 'interviews'
  | 'activity'
  | 'invitations'
  | 'notifications'
  | 'integrations'
  | 'settings'
  | 'help'
  | 'profile';

const VALID_TABS = new Set<string>([
  'overview',
  'projects',
  'rooms',
  'interviews',
  'activity',
  'invitations',
  'notifications',
  'integrations',
  'settings',
  'help',
  'profile',
]);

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
  const { user, accessToken, logout } = useAuthStore();
  const unreadCount = useNotificationStore((s) => s.unreadCount);
  const loadNotifications = useNotificationStore((s) => s.loadNotifications);
  const connectNotificationWs = useNotificationStore((s) => s.connectRealtime);
  const disconnectNotificationWs = useNotificationStore((s) => s.disconnectRealtime);
  const {
    sidebarCollapsed,
    toggleSidebar,
    uiTheme,
    toggleUiTheme,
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

  const { rooms, loading: roomsLoading, loadRooms, createRoom, joinRoom } = useRoomStore();

  const [searchParams] = useSearchParams();
  const initialTab = searchParams.get('tab');
  const [activeTab, setActiveTab] = useState<DashboardTab>(
    initialTab && VALID_TABS.has(initialTab) ? (initialTab as DashboardTab) : 'overview',
  );
  const [mobileNavOpen, setMobileNavOpen] = useState(false);

  const [roleFilter, setRoleFilter] = useState<'ALL' | 'OWNER' | 'SHARED'>('ALL');
  const [projectSort, setProjectSort] = useState<'recent' | 'name' | 'files'>('recent');
  const [projectView, setProjectView] = useState<'grid' | 'list'>('grid');
  const [openProjectMenuId, setOpenProjectMenuId] = useState<string | null>(null);

  const [createModalOpen, setCreateModalOpen] = useState(false);
  const [createInterviewOpen, setCreateInterviewOpen] = useState(false);
  const [interviews, setInterviews] = useState<InterviewSummaryListItem[]>([]);
  const [interviewsLoading, setInterviewsLoading] = useState(false);
  const [interviewStatusFilter, setInterviewStatusFilter] = useState<'ALL' | InterviewStatus>('ALL');
  const [interviewJoinInput, setInterviewJoinInput] = useState('');
  const [interviewJoinError, setInterviewJoinError] = useState<string | null>(null);
  const [selectedInterviewReport, setSelectedInterviewReport] = useState<InterviewReport | null>(
    null,
  );
  const [githubStatus, setGithubStatus] = useState<GitHubStatus | null>(null);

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
    void fetchGitHubStatus().then(setGithubStatus).catch(() => undefined);
  }, [loadProjects, loadRooms]);

  useEffect(() => {
    if (!accessToken) {
      disconnectNotificationWs();
      return;
    }
    void loadNotifications(0, 15);
    connectNotificationWs(accessToken);
  }, [accessToken, loadNotifications, connectNotificationWs, disconnectNotificationWs]);

  useEffect(() => {
    if (activeTab === 'settings') {
      void refreshHealth();
    }
  }, [activeTab, refreshHealth]);

  const handleSearchChange = (value: string) => {
    setSearchQuery(value);
    void loadProjects(value);
  };

  const sortedAndFilteredProjects = useMemo(() => {
    const base =
      roleFilter === 'OWNER'
        ? projects.filter((p) => p.currentUserRole === 'OWNER')
        : roleFilter === 'SHARED'
          ? projects.filter((p) => p.currentUserRole !== 'OWNER')
          : [...projects];

    if (projectSort === 'name') {
      return [...base].sort((a, b) => a.name.localeCompare(b.name));
    }
    if (projectSort === 'files') {
      return [...base].sort((a, b) => b.fileCount - a.fileCount);
    }
    return [...base].sort(
      (a, b) =>
        new Date(b.lastOpenedAt || b.updatedAt).getTime() -
        new Date(a.lastOpenedAt || a.updatedAt).getTime(),
    );
  }, [projects, roleFilter, projectSort]);

  const recentProjects = useMemo(() => projects.slice(0, 6), [projects]);

  const activeRooms = useMemo(
    () => rooms.filter((r) => r.status === 'ACTIVE').slice(0, 3),
    [rooms],
  );
  const upcomingInterviews = useMemo(
    () =>
      interviews
        .filter((s) => s.status === 'ACTIVE' || s.status === 'SCHEDULED' || s.status === 'PAUSED')
        .slice(0, 3),
    [interviews],
  );

  const primaryNav: Array<{ id: DashboardTab; label: string; icon: typeof LayoutDashboard }> = [
    { id: 'overview', label: 'Overview', icon: LayoutDashboard },
    { id: 'projects', label: 'Projects', icon: FolderGit2 },
    { id: 'rooms', label: 'Coding Rooms', icon: Radio },
    { id: 'interviews', label: 'Interviews', icon: Briefcase },
    { id: 'activity', label: 'Activity', icon: Activity },
  ];

  const communicationNav: Array<{ id: DashboardTab; label: string; icon: typeof Mail }> = [
    { id: 'invitations', label: 'Invitations', icon: Mail },
    { id: 'notifications', label: 'Notifications', icon: Bell },
  ];

  const secondaryNav: Array<{ id: DashboardTab; label: string; icon: typeof Settings }> = [
    { id: 'integrations', label: 'Integrations', icon: Plug },
    { id: 'settings', label: 'Settings', icon: Settings },
    { id: 'help', label: 'Help', icon: HelpCircle },
  ];

  const sectionTitle =
    activeTab === 'overview'
      ? 'Overview'
      : activeTab === 'projects'
        ? 'Projects'
        : activeTab === 'rooms'
          ? 'Coding Rooms'
          : activeTab === 'interviews'
            ? 'Interviews'
            : activeTab === 'activity'
              ? 'Activity'
              : activeTab === 'invitations'
                ? 'Invitations'
                : activeTab === 'notifications'
                  ? 'Notifications'
                  : activeTab === 'integrations'
                    ? 'Integrations'
                    : activeTab === 'settings'
                      ? 'Settings'
                      : activeTab === 'help'
                        ? 'Help & Shortcuts'
                        : 'Profile';

  const handleLogout = async () => {
    await logout();
    navigate('/login', { replace: true });
  };

  const renderProjectCard = (project: ProjectSummary) => {
    const isOwner = project.currentUserRole === 'OWNER';
    const menuOpen = openProjectMenuId === project.id;

    return (
      <div
        key={project.id}
        className="group relative flex flex-col justify-between rounded-panel border border-border-subtle bg-surface p-4 transition-colors hover:border-border-strong"
      >
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0">
            <button
              type="button"
              onClick={() => navigate(`/projects/${project.id}`)}
              className="truncate text-left text-sm font-semibold text-content-primary hover:text-accent-primary"
            >
              {project.name}
            </button>
            <div className="mt-1.5 flex flex-wrap items-center gap-2 text-[11px] text-content-secondary">
              <span className="rounded border border-border-subtle bg-panel px-1.5 py-0.5 font-mono text-[10px] uppercase text-content-primary">
                {project.defaultLanguage}
              </span>
              <span>{project.currentUserRole}</span>
              <span>&bull;</span>
              <span className="inline-flex items-center gap-1">
                <Files className="h-3 w-3 text-content-muted" />
                {project.fileCount}
              </span>
              <span className="inline-flex items-center gap-1">
                <Users className="h-3 w-3 text-content-muted" />
                {project.memberCount}
              </span>
            </div>
          </div>

          {isOwner && (
            <div className="relative flex items-center gap-0.5">
              <button
                type="button"
                aria-label={`More actions for ${project.name}`}
                onClick={() => setOpenProjectMenuId(menuOpen ? null : project.id)}
                className="rounded-md p-1 text-content-muted transition-colors hover:bg-panel hover:text-content-primary"
              >
                <MoreHorizontal className="h-4 w-4" />
              </button>

              {menuOpen && (
                <div className="absolute right-0 top-7 z-20 w-40 rounded-md border border-border-strong bg-surface py-1 shadow-modal">
                  {project.currentUserRole !== 'VIEWER' && (
                    <button
                      type="button"
                      onClick={() => {
                        setOpenProjectMenuId(null);
                        setRoomProject(project);
                      }}
                      className="flex w-full items-center gap-2 px-3 py-1.5 text-left text-xs text-content-primary hover:bg-panel"
                    >
                      <Radio className="h-3.5 w-3.5 text-accent-primary" />
                      Start Room
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => {
                      setOpenProjectMenuId(null);
                      setRenamingProject(project);
                    }}
                    className="flex w-full items-center gap-2 px-3 py-1.5 text-left text-xs text-content-primary hover:bg-panel"
                  >
                    <Pencil className="h-3.5 w-3.5" />
                    Rename Project
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setOpenProjectMenuId(null);
                      setDeletingProject(project);
                    }}
                    className="flex w-full items-center gap-2 px-3 py-1.5 text-left text-xs text-status-error hover:bg-status-error/10"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                    Delete Project
                  </button>
                </div>
              )}
            </div>
          )}
        </div>

        <div className="mt-4 flex items-center justify-between gap-2 border-t border-border-subtle pt-3">
          <div className="flex items-center gap-1.5">
            <Button
              size="sm"
              leftIcon={<FolderOpen className="h-3.5 w-3.5" />}
              onClick={() => navigate(`/projects/${project.id}`)}
            >
              Open
            </Button>
            {project.currentUserRole !== 'VIEWER' && (
              <Button
                variant="secondary"
                size="sm"
                aria-label={`Start Room for ${project.name}`}
                leftIcon={<Radio className="h-3.5 w-3.5 text-accent-primary" />}
                onClick={() => setRoomProject(project)}
              >
                Room
              </Button>
            )}
          </div>

          <div className="flex items-center gap-1">
            {isOwner && (
              <div className="flex items-center gap-0.5 sm:opacity-0 sm:group-hover:opacity-100 focus-within:opacity-100 transition-opacity">
                <button
                  type="button"
                  aria-label={`Rename ${project.name}`}
                  title="Rename project"
                  onClick={() => setRenamingProject(project)}
                  className="rounded p-1 text-content-muted hover:bg-panel hover:text-content-primary"
                >
                  <Pencil className="h-3.5 w-3.5" />
                </button>
                <button
                  type="button"
                  aria-label={`Delete ${project.name}`}
                  title="Delete project"
                  onClick={() => setDeletingProject(project)}
                  className="rounded p-1 text-content-muted hover:bg-status-error/15 hover:text-status-error"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </div>
            )}
            <span className="inline-flex items-center gap-1 text-[11px] text-content-muted">
              <Clock className="h-3 w-3" />
              {formatRelativeTime(project.lastOpenedAt || project.updatedAt)}
            </span>
          </div>
        </div>
      </div>
    );
  };

  const renderSidebarContent = (collapsed: boolean) => (
    <div className="flex h-full flex-col justify-between">
      <div className="space-y-5">
        <div className="flex items-center justify-between px-1">
          {!collapsed && (
            <Link to="/" className="focus:outline-none">
              <BrandLogo size="sm" />
            </Link>
          )}
          <button
            type="button"
            onClick={() => (mobileNavOpen ? setMobileNavOpen(false) : toggleSidebar())}
            aria-label="Toggle sidebar"
            className="rounded-md p-1.5 text-content-muted transition-colors hover:bg-panel hover:text-content-primary"
          >
            {mobileNavOpen ? <X className="h-4 w-4" /> : <PanelLeft className="h-4 w-4" />}
          </button>
        </div>

        <nav aria-label="Primary dashboard navigation" className="space-y-1">
          {primaryNav.map((item) => {
            const Icon = item.icon;
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  setActiveTab(item.id);
                  setMobileNavOpen(false);
                }}
                title={item.label}
                className={`flex items-center gap-2.5 rounded-md transition-colors ${
                  collapsed ? 'mx-auto h-9 w-9 justify-center' : 'w-full px-2.5 py-2 text-left'
                } text-xs font-medium ${
                  active
                    ? 'bg-accent-primary/12 text-content-primary border border-accent-primary/25'
                    : 'border border-transparent text-content-secondary hover:bg-panel hover:text-content-primary'
                }`}
              >
                <Icon
                  className={`h-4 w-4 shrink-0 ${active ? 'text-accent-primary' : 'text-content-muted'}`}
                />
                {!collapsed && <span>{item.label}</span>}
              </button>
            );
          })}
        </nav>

        <div className="border-t border-border-subtle pt-4">
          {!collapsed && (
            <p className="mb-1.5 px-2.5 text-[10px] font-semibold uppercase tracking-wider text-content-muted">
              Communication
            </p>
          )}
          <nav aria-label="Communication dashboard navigation" className="space-y-1">
            {communicationNav.map((item) => {
              const Icon = item.icon;
              const active = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => {
                    setActiveTab(item.id);
                    setMobileNavOpen(false);
                  }}
                  title={item.label}
                  className={`flex items-center justify-between gap-2 rounded-md transition-colors ${
                    collapsed ? 'mx-auto h-9 w-9 justify-center' : 'w-full px-2.5 py-2 text-left'
                  } text-xs font-medium ${
                    active
                      ? 'bg-accent-primary/12 text-content-primary border border-accent-primary/25'
                      : 'border border-transparent text-content-secondary hover:bg-panel hover:text-content-primary'
                  }`}
                >
                  <span className="flex items-center gap-2.5">
                    <Icon
                      className={`h-4 w-4 shrink-0 ${active ? 'text-accent-primary' : 'text-content-muted'}`}
                    />
                    {!collapsed && <span>{item.label}</span>}
                  </span>
                  {!collapsed && item.id === 'notifications' && unreadCount > 0 && (
                    <span className="rounded-full bg-accent-primary/15 px-1.5 py-0.5 text-[10px] font-semibold text-accent-primary">
                      {unreadCount}
                    </span>
                  )}
                </button>
              );
            })}
          </nav>
        </div>

        <div className="border-t border-border-subtle pt-4">
          {!collapsed && (
            <p className="mb-1.5 px-2.5 text-[10px] font-semibold uppercase tracking-wider text-content-muted">
              Preferences
            </p>
          )}
          <nav aria-label="Secondary dashboard navigation" className="space-y-1">
            {secondaryNav.map((item) => {
              const Icon = item.icon;
              const active = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => {
                    setActiveTab(item.id);
                    setMobileNavOpen(false);
                  }}
                  title={item.label}
                  className={`flex items-center gap-2.5 rounded-md transition-colors ${
                    collapsed ? 'mx-auto h-9 w-9 justify-center' : 'w-full px-2.5 py-2 text-left'
                  } text-xs font-medium ${
                    active
                      ? 'bg-accent-primary/12 text-content-primary border border-accent-primary/25'
                      : 'border border-transparent text-content-secondary hover:bg-panel hover:text-content-primary'
                  }`}
                >
                  <Icon
                    className={`h-4 w-4 shrink-0 ${active ? 'text-accent-primary' : 'text-content-muted'}`}
                  />
                  {!collapsed && <span>{item.label}</span>}
                </button>
              );
            })}
          </nav>
        </div>
      </div>

      {/* Bottom Controls: Profile, Theme, Logout */}
      <div className="space-y-2 border-t border-border-subtle pt-3">
        {user && (
          <button
            type="button"
            onClick={() => {
              setActiveTab('profile');
              setMobileNavOpen(false);
            }}
            aria-label="User Profile"
            className={`flex items-center gap-2.5 rounded-md border transition-colors ${
              activeTab === 'profile'
                ? 'border-accent-primary/30 bg-accent-primary/10'
                : 'border-border-subtle bg-canvas hover:border-border-strong'
            } ${collapsed ? 'mx-auto h-9 w-9 justify-center p-0' : 'w-full p-2 text-left'}`}
          >
            <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-accent-primary/15 text-[11px] font-semibold text-accent-primary">
              {user.fullName.slice(0, 2).toUpperCase()}
            </div>
            {!collapsed && (
              <div className="min-w-0">
                <p className="truncate text-xs font-medium text-content-primary">{user.fullName}</p>
                <p className="truncate font-mono text-[10px] text-content-muted">@{user.username}</p>
              </div>
            )}
          </button>
        )}

        <div className={`flex gap-1.5 ${collapsed ? 'flex-col items-center' : 'items-center'}`}>
          <button
            type="button"
            onClick={toggleUiTheme}
            aria-label={uiTheme === 'dark' ? 'Switch to light theme' : 'Switch to dark theme'}
            title={uiTheme === 'dark' ? 'Switch to light theme' : 'Switch to dark theme'}
            className={`inline-flex items-center justify-center gap-1.5 rounded-md border border-border-subtle bg-canvas text-xs text-content-secondary transition-colors hover:border-border-strong hover:text-content-primary ${
              collapsed ? 'h-8 w-8' : 'h-8 flex-1 px-2.5'
            }`}
          >
            {uiTheme === 'dark' ? <Sun className="h-3.5 w-3.5" /> : <Moon className="h-3.5 w-3.5" />}
            {!collapsed && <span>{uiTheme === 'dark' ? 'Light' : 'Dark'}</span>}
          </button>

          <button
            type="button"
            onClick={() => void handleLogout()}
            aria-label="Sign out"
            title="Sign out"
            className={`inline-flex items-center justify-center gap-1.5 rounded-md border border-border-subtle bg-canvas text-xs text-content-secondary transition-colors hover:border-status-error/40 hover:text-status-error ${
              collapsed ? 'h-8 w-8' : 'h-8 flex-1 px-2.5'
            }`}
          >
            <LogOut className="h-3.5 w-3.5" />
            {!collapsed && <span>Logout</span>}
          </button>
        </div>
      </div>
    </div>
  );

  return (
    <div className="flex h-screen overflow-hidden bg-canvas text-content-primary">
      {/* Desktop Sidebar */}
      <aside
        aria-label="Dashboard Sidebar"
        className={`hidden shrink-0 flex-col border-r border-border-subtle bg-surface transition-all md:flex ${
          sidebarCollapsed ? 'w-16 p-2.5' : 'w-60 p-3'
        }`}
      >
        {renderSidebarContent(sidebarCollapsed)}
      </aside>

      {/* Mobile Drawer Sidebar */}
      {mobileNavOpen && (
        <div
          className="fixed inset-0 z-50 flex md:hidden"
          role="dialog"
          aria-modal="true"
          aria-label="Mobile Navigation"
        >
          <div className="w-64 border-r border-border-subtle bg-surface p-3 shadow-modal">
            {renderSidebarContent(false)}
          </div>
          <div className="flex-1 bg-black/50" onClick={() => setMobileNavOpen(false)} />
        </div>
      )}

      {/* Main Shell */}
      <div className="flex min-w-0 flex-1 flex-col overflow-hidden">
        {/* Top Utility Header */}
        <header className="flex h-14 shrink-0 items-center justify-between gap-3 border-b border-border-subtle bg-surface/85 px-4 backdrop-blur-sm md:px-6">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => setMobileNavOpen(true)}
              aria-label="Open navigation menu"
              className="rounded-md p-1.5 text-content-secondary hover:bg-panel hover:text-content-primary md:hidden"
            >
              <PanelLeft className="h-4 w-4" />
            </button>
            <h1 className="text-sm font-semibold tracking-tight text-content-primary sm:text-base">
              {sectionTitle}
            </h1>
          </div>

          <div className="flex min-w-0 flex-1 items-center justify-end gap-2 sm:max-w-lg sm:gap-2.5">
            <div className="min-w-0 flex-1 max-w-[165px] sm:max-w-xs">
              <Input
                placeholder="Search projects..."
                aria-label="Search projects"
                value={searchQuery}
                onChange={(e) => handleSearchChange(e.target.value)}
                leftIcon={<Search className="h-3.5 w-3.5" />}
                className="h-8 text-xs"
              />
            </div>

            {activeTab === 'interviews' ? (
              <Button
                size="sm"
                leftIcon={<Plus className="h-3.5 w-3.5" />}
                onClick={() => setCreateInterviewOpen(true)}
              >
                Create Interview
              </Button>
            ) : activeTab === 'rooms' ? (
              <Button
                size="sm"
                leftIcon={<DoorOpen className="h-3.5 w-3.5" />}
                onClick={() => setJoinRoomModalOpen(true)}
              >
                Join Room
              </Button>
            ) : (
              <Button
                size="sm"
                leftIcon={<Plus className="h-3.5 w-3.5" />}
                onClick={() => setCreateModalOpen(true)}
              >
                Create Project
              </Button>
            )}

            <NotificationBell
              onOpenNotificationsPage={() => setActiveTab('notifications')}
              onOpenInvitationsPage={() => setActiveTab('invitations')}
            />
          </div>
        </header>

        {/* Scrollable Content */}
        <main className="flex-1 overflow-y-auto p-4 md:p-6">
          <div className="mx-auto max-w-6xl space-y-6">
            {/* OVERVIEW */}
            {activeTab === 'overview' && (
              <>
                <section className="flex flex-wrap items-center justify-between gap-4 rounded-panel border border-border-subtle bg-surface p-5">
                  <div>
                    <h2 className="text-xl font-semibold tracking-tight text-content-primary">
                      Welcome back, {user?.fullName || 'Developer'}
                    </h2>
                    <p className="mt-1 text-xs text-content-secondary">
                      Resume recent projects, jump into a coding room, or host a technical interview.
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <Button
                      size="sm"
                      leftIcon={<Plus className="h-3.5 w-3.5" />}
                      onClick={() => setCreateModalOpen(true)}
                    >
                      New Project
                    </Button>
                    <Button
                      size="sm"
                      variant="secondary"
                      leftIcon={<FolderGit2 className="h-3.5 w-3.5" />}
                      onClick={() => setGithubImportOpen(true)}
                    >
                      Import GitHub Repo
                    </Button>
                    <Button
                      size="sm"
                      variant="secondary"
                      leftIcon={<DoorOpen className="h-3.5 w-3.5" />}
                      onClick={() => setJoinRoomModalOpen(true)}
                    >
                      Join Coding Room
                    </Button>
                    <Button
                      size="sm"
                      variant="secondary"
                      leftIcon={<Briefcase className="h-3.5 w-3.5" />}
                      onClick={() => setCreateInterviewOpen(true)}
                    >
                      Create Interview
                    </Button>
                  </div>
                </section>

                {/* Recently Opened Projects */}
                <section className="space-y-3">
                  <div className="flex items-center justify-between">
                    <h2 className="text-sm font-semibold text-content-primary">Recent Projects</h2>
                    {projects.length > 0 && (
                      <Button variant="ghost" size="sm" onClick={() => setActiveTab('projects')}>
                        View all ({projects.length})
                      </Button>
                    )}
                  </div>

                  {projectsLoading && projects.length === 0 ? (
                    <div className="rounded-panel border border-border-subtle bg-surface p-8 text-center text-xs text-content-secondary">
                      Loading your projects...
                    </div>
                  ) : recentProjects.length === 0 ? (
                    <div className="flex flex-col items-center justify-center rounded-panel border border-dashed border-border-subtle bg-surface p-8 text-center">
                      <Code2 className="h-7 w-7 text-accent-primary" />
                      <p className="mt-2.5 text-sm font-medium text-content-primary">No projects yet</p>
                      <p className="mt-1 max-w-sm text-xs text-content-secondary">
                        Create a new workspace or import a repository from GitHub to start coding.
                      </p>
                      <Button
                        size="sm"
                        className="mt-4"
                        leftIcon={<Plus className="h-3.5 w-3.5" />}
                        onClick={() => setCreateModalOpen(true)}
                      >
                        Create First Project
                      </Button>
                    </div>
                  ) : (
                    <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                      {recentProjects.map(renderProjectCard)}
                    </div>
                  )}
                </section>

                {/* Compact Rooms + Interviews Snapshot */}
                <div className="grid gap-5 lg:grid-cols-2">
                  <section className="space-y-3 rounded-panel border border-border-subtle bg-surface p-4">
                    <div className="flex items-center justify-between">
                      <h2 className="text-xs font-semibold uppercase tracking-wider text-content-secondary">
                        Active Coding Rooms
                      </h2>
                      <button
                        type="button"
                        onClick={() => setActiveTab('rooms')}
                        className="text-xs font-medium text-accent-primary hover:underline"
                      >
                        Open rooms
                      </button>
                    </div>
                    {activeRooms.length === 0 ? (
                      <p className="py-4 text-xs text-content-muted">
                        No active rooms right now. Start one from any project or join via room code.
                      </p>
                    ) : (
                      <div className="divide-y divide-border-subtle">
                        {activeRooms.map((room) => (
                          <div
                            key={room.id}
                            className="flex items-center justify-between gap-3 py-2.5 text-xs"
                          >
                            <div className="min-w-0">
                              <p className="truncate font-medium text-content-primary">{room.name}</p>
                              <p className="truncate font-mono text-[11px] text-content-muted">
                                {room.roomCode} &bull; {room.onlineCount} online
                              </p>
                            </div>
                            <Button
                              size="sm"
                              variant="secondary"
                              onClick={() => navigate(`/rooms/${room.id}`)}
                            >
                              Enter
                            </Button>
                          </div>
                        ))}
                      </div>
                    )}
                  </section>

                  <section className="space-y-3 rounded-panel border border-border-subtle bg-surface p-4">
                    <div className="flex items-center justify-between">
                      <h2 className="text-xs font-semibold uppercase tracking-wider text-content-secondary">
                        Upcoming &amp; Active Interviews
                      </h2>
                      <button
                        type="button"
                        onClick={() => setActiveTab('interviews')}
                        className="text-xs font-medium text-accent-primary hover:underline"
                      >
                        All interviews
                      </button>
                    </div>
                    {upcomingInterviews.length === 0 ? (
                      <p className="py-4 text-xs text-content-muted">
                        No active or scheduled interviews. Create an interview session anytime.
                      </p>
                    ) : (
                      <div className="divide-y divide-border-subtle">
                        {upcomingInterviews.map((session) => (
                          <div
                            key={session.id}
                            className="flex items-center justify-between gap-3 py-2.5 text-xs"
                          >
                            <div className="min-w-0">
                              <p className="truncate font-medium text-content-primary">
                                {session.title}
                              </p>
                              <p className="truncate text-[11px] text-content-muted">
                                {session.problemTitle} &bull; {session.status}
                              </p>
                            </div>
                            <Button
                              size="sm"
                              variant="secondary"
                              onClick={() => navigate(`/interviews/${session.id}`)}
                            >
                              Open
                            </Button>
                          </div>
                        ))}
                      </div>
                    )}
                  </section>
                </div>
              </>
            )}

            {/* DEDICATED PROJECTS PAGE */}
            {activeTab === 'projects' && (
              <section className="space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="flex flex-wrap items-center gap-2">
                    <div className="flex rounded-md border border-border-subtle bg-surface p-0.5 text-xs">
                      {(['ALL', 'OWNER', 'SHARED'] as const).map((filterKey) => (
                        <button
                          key={filterKey}
                          type="button"
                          onClick={() => setRoleFilter(filterKey)}
                          className={`rounded px-2.5 py-1 text-[11px] font-medium transition-colors ${
                            roleFilter === filterKey
                              ? 'bg-accent-primary text-white'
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

                    <select
                      aria-label="Sort projects"
                      value={projectSort}
                      onChange={(e) =>
                        setProjectSort(e.target.value as 'recent' | 'name' | 'files')
                      }
                      className="h-8 rounded-md border border-border-subtle bg-surface px-2.5 text-xs text-content-primary"
                    >
                      <option value="recent">Sort: Recent</option>
                      <option value="name">Sort: Name</option>
                      <option value="files">Sort: Files</option>
                    </select>

                    <div className="flex rounded-md border border-border-subtle bg-surface p-0.5">
                      <button
                        type="button"
                        aria-label="Grid view"
                        onClick={() => setProjectView('grid')}
                        className={`rounded p-1.5 ${
                          projectView === 'grid'
                            ? 'bg-panel text-content-primary'
                            : 'text-content-muted hover:text-content-primary'
                        }`}
                      >
                        <LayoutGrid className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        aria-label="List view"
                        onClick={() => setProjectView('list')}
                        className={`rounded p-1.5 ${
                          projectView === 'list'
                            ? 'bg-panel text-content-primary'
                            : 'text-content-muted hover:text-content-primary'
                        }`}
                      >
                        <List className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>

                  <div className="flex items-center gap-2">
                    <Button
                      variant="secondary"
                      size="sm"
                      leftIcon={<FolderGit2 className="h-3.5 w-3.5" />}
                      onClick={() => setGithubImportOpen(true)}
                    >
                      Import Repository
                    </Button>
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

                {!projectsLoading && sortedAndFilteredProjects.length === 0 ? (
                  <div className="rounded-panel border border-border-subtle bg-surface p-8 text-center text-xs text-content-secondary">
                    {searchQuery
                      ? `No projects matching "${searchQuery}".`
                      : 'No projects match this filter.'}
                  </div>
                ) : projectView === 'grid' ? (
                  <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                    {sortedAndFilteredProjects.map(renderProjectCard)}
                  </div>
                ) : (
                  <div className="overflow-hidden rounded-panel border border-border-subtle bg-surface divide-y divide-border-subtle">
                    {sortedAndFilteredProjects.map((project) => (
                      <div
                        key={project.id}
                        className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 text-xs hover:bg-panel/40"
                      >
                        <div className="flex min-w-0 items-center gap-3">
                          <Code2 className="h-4 w-4 shrink-0 text-accent-primary" />
                          <div className="min-w-0">
                            <button
                              type="button"
                              onClick={() => navigate(`/projects/${project.id}`)}
                              className="truncate font-semibold text-content-primary hover:text-accent-primary"
                            >
                              {project.name}
                            </button>
                            <p className="text-[11px] text-content-muted">
                              {project.defaultLanguage.toUpperCase()} &bull; {project.currentUserRole}{' '}
                              &bull; {project.fileCount} files &bull;{' '}
                              {formatRelativeTime(project.lastOpenedAt || project.updatedAt)}
                            </p>
                          </div>
                        </div>
                        <div className="flex items-center gap-1.5">
                          <Button size="sm" onClick={() => navigate(`/projects/${project.id}`)}>
                            Open
                          </Button>
                          {project.currentUserRole === 'OWNER' && (
                            <>
                              <Button
                                size="sm"
                                variant="ghost"
                                aria-label={`Rename ${project.name}`}
                                onClick={() => setRenamingProject(project)}
                              >
                                <Pencil className="h-3.5 w-3.5" />
                              </Button>
                              <Button
                                size="sm"
                                variant="ghost"
                                aria-label={`Delete ${project.name}`}
                                className="text-status-error hover:bg-status-error/10"
                                onClick={() => setDeletingProject(project)}
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                              </Button>
                            </>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </section>
            )}

            {/* CODING ROOMS */}
            {activeTab === 'rooms' && (
              <section className="space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <p className="text-xs text-content-secondary">
                    Collaborate in shared code rooms with voice, video, screen sharing, and chat.
                  </p>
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
                  <div className="rounded-panel border border-dashed border-border-subtle bg-surface p-8 text-center text-xs text-content-secondary">
                    No coding rooms yet. Start a room from any owned or editable project.
                  </div>
                ) : (
                  <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                    {rooms.map((room) => (
                      <Card key={room.id} variant="surface" className="flex flex-col justify-between">
                        <CardHeader className="space-y-1.5">
                          <div className="flex items-start justify-between gap-2">
                            <div className="min-w-0">
                              <CardTitle className="truncate">{room.name}</CardTitle>
                              <CardDescription className="truncate font-mono text-[11px]">
                                {room.roomCode} &bull; {room.projectName}
                              </CardDescription>
                            </div>
                            <Badge variant={room.status === 'ACTIVE' ? 'success' : 'default'}>
                              {room.status}
                            </Badge>
                          </div>
                        </CardHeader>
                        <CardContent className="flex items-center justify-between text-xs text-content-secondary">
                          <span>Role: {room.currentUserRole}</span>
                          <span>
                            {room.onlineCount}/{room.memberCount} active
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

            {/* INTERVIEWS */}
            {activeTab === 'interviews' && (
              <section className="space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <p className="text-xs text-content-secondary">
                    Manage technical interviews, candidate invites, test cases, and private reports.
                  </p>
                  <Button
                    size="sm"
                    variant="secondary"
                    loading={interviewsLoading}
                    onClick={loadInterviews}
                  >
                    Refresh
                  </Button>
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
                    className="h-8 min-w-[260px] flex-1 text-xs"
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
                            ? 'border-accent-primary/60 bg-accent-primary/15 text-accent-primary'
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
                      <Card className="p-8 text-center text-xs text-content-secondary">
                        <p>
                          {interviews.length === 0
                            ? 'No interview sessions yet. Click "Create Interview" to host one.'
                            : `No ${interviewStatusFilter.toLowerCase()} interview sessions found.`}
                        </p>
                      </Card>
                    );
                  }
                  return (
                    <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
                      {filteredInterviews.map((session) => (
                        <Card key={session.id} variant="surface" className="flex flex-col justify-between">
                          <CardHeader className="pb-2">
                            <div className="flex items-start justify-between gap-2">
                              <div className="min-w-0">
                                <CardTitle className="truncate text-sm">{session.title}</CardTitle>
                                <CardDescription className="truncate text-xs">
                                  {session.problemTitle} &bull; {session.defaultLanguage.toUpperCase()}
                                  {session.difficulty ? ` · ${session.difficulty}` : ''}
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
                              <span>Code</span>
                              <span className="font-mono text-content-primary">{session.roomCode}</span>
                            </div>
                            <div className="flex items-center justify-between">
                              <span>Role</span>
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

            {/* ACTIVITY */}
            {activeTab === 'activity' && (
              <ActivityFeedView
                projects={projects}
                rooms={rooms}
                interviews={interviews}
                onOpenProject={(id) => navigate(`/projects/${id}`)}
                onOpenRoom={(id) => navigate(`/rooms/${id}`)}
                onOpenInterview={(id) => navigate(`/interviews/${id}`)}
              />
            )}

            {/* INTEGRATIONS */}
            {activeTab === 'integrations' && (
              <section className="space-y-4">
                <ErrorBoundary compact fallbackTitle="GitHub integration failed to load">
                  <Suspense fallback={<PanelLoader label="Loading GitHub integration..." />}>
                    <GitHubSettingsCard onOpenImport={() => setGithubImportOpen(true)} />
                  </Suspense>
                </ErrorBoundary>
              </section>
            )}

            {/* PROFILE */}
            {activeTab === 'profile' && user && (
              <section className="space-y-4">
                <div className="flex items-center justify-between">
                  <div>
                    <h2 className="text-base font-semibold text-content-primary">User Profile</h2>
                    <p className="text-xs text-content-secondary">
                      Developer identity and account details
                    </p>
                  </div>
                  <Link to="/profile">
                    <Button size="sm">Edit Full Profile</Button>
                  </Link>
                </div>

                <Card variant="surface">
                  <CardHeader className="flex flex-row items-center justify-between">
                    <div className="flex items-center gap-3">
                      <div className="flex h-12 w-12 items-center justify-center rounded-full bg-accent-primary/15 text-sm font-semibold text-accent-primary">
                        {user.fullName.slice(0, 2).toUpperCase()}
                      </div>
                      <div>
                        <CardTitle>{user.fullName}</CardTitle>
                        <CardDescription className="font-mono">
                          @{user.username} &bull; {user.email}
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
                      <p className="text-content-muted">Member Since</p>
                      <p className="mt-1 font-mono text-content-primary">
                        {new Date(user.createdAt).toLocaleDateString()}
                      </p>
                    </div>
                  </CardContent>
                </Card>
              </section>
            )}

            {/* SETTINGS */}
            {activeTab === 'settings' && (
              <section className="space-y-5">
                <div>
                  <h2 className="text-base font-semibold text-content-primary">
                    Workspace Settings
                  </h2>
                  <p className="text-xs text-content-secondary">
                    Customize theme, editor preferences, and connected services.
                  </p>
                </div>

                <div className="grid gap-4 md:grid-cols-2">
                  <Card variant="surface">
                    <CardHeader>
                      <CardTitle className="flex items-center gap-2">
                        <SunMoon className="h-4 w-4 text-accent-primary" />
                        Appearance &amp; Editor
                      </CardTitle>
                    </CardHeader>
                    <CardContent className="space-y-4 text-xs">
                      <div className="flex items-center justify-between">
                        <div>
                          <p className="font-medium text-content-primary">Interface Theme</p>
                          <p className="text-content-muted">Synced across workspace views</p>
                        </div>
                        <div className="flex gap-1.5">
                          <Button
                            size="sm"
                            variant={uiTheme === 'dark' ? 'primary' : 'secondary'}
                            onClick={() => useAppStore.getState().setUiTheme('dark')}
                          >
                            Dark
                          </Button>
                          <Button
                            size="sm"
                            variant={uiTheme === 'light' ? 'primary' : 'secondary'}
                            onClick={() => useAppStore.getState().setUiTheme('light')}
                          >
                            Light
                          </Button>
                        </div>
                      </div>

                      <div className="flex items-center justify-between">
                        <div>
                          <p className="font-medium text-content-primary">Editor Scheme</p>
                          <p className="text-content-muted">Independent syntax scheme override</p>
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
                          <p className="font-medium text-content-primary">Editor Font Size</p>
                          <p className="text-content-muted">Monospace code size</p>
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
                        <Activity className="h-4 w-4 text-accent-primary" />
                        Service Diagnostics
                      </CardTitle>
                      <CardDescription>On-demand connectivity status</CardDescription>
                    </CardHeader>
                    <CardContent className="space-y-3 text-xs">
                      <div className="flex justify-between border-b border-border-subtle pb-2">
                        <span className="text-content-secondary">Workspace Service</span>
                        <Badge variant={health?.status === 'UP' ? 'success' : 'default'}>
                          {health?.status ?? 'IDLE'}
                        </Badge>
                      </div>
                      <div className="flex justify-between">
                        <span className="text-content-secondary">Storage Status</span>
                        <Badge variant={health?.database === 'UP' ? 'success' : 'default'}>
                          {health?.database ?? 'IDLE'}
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
                        Check Service Status
                      </Button>
                    </CardFooter>
                  </Card>
                </div>

                {/* Connected GitHub Integration Card */}
                <ErrorBoundary compact fallbackTitle="GitHub settings failed to load">
                  <Suspense fallback={<PanelLoader label="Loading GitHub settings..." />}>
                    <GitHubSettingsCard onOpenImport={() => setGithubImportOpen(true)} />
                  </Suspense>
                </ErrorBoundary>

                {githubStatus && (
                  <p className="text-[11px] text-content-muted">
                    Quick switch: view repository management anytime in the{' '}
                    <button
                      type="button"
                      onClick={() => setActiveTab('integrations')}
                      className="text-accent-primary hover:underline"
                    >
                      Integrations
                    </button>{' '}
                    section.
                  </p>
                )}
              </section>
            )}

            {/* INVITATIONS */}
            {activeTab === 'invitations' && (
              <InvitationsView onOpenProject={(projectId) => navigate(`/projects/${projectId}`)} />
            )}

            {/* NOTIFICATIONS */}
            {activeTab === 'notifications' && (
              <NotificationsView onOpenProject={(projectId) => navigate(`/projects/${projectId}`)} />
            )}

            {/* HELP */}
            {activeTab === 'help' && <HelpReferenceView />}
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
        onConfirmDelete={async (projectId) => {
          await deleteProject(projectId);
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
