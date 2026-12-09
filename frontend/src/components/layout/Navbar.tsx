import { Link, useLocation, useNavigate } from 'react-router-dom';
import { Code2, LogOut, PanelLeft, RefreshCw, Terminal, User } from 'lucide-react';
import { useShallow } from 'zustand/react/shallow';
import { useAppStore } from '../../store/useAppStore';
import { useAuthStore } from '../../store/useAuthStore';
import { Badge } from '../ui/Badge';
import { Button } from '../ui/Button';

interface NavbarProps {
  showSidebarToggle?: boolean;
}

export function Navbar({ showSidebarToggle = false }: NavbarProps) {
  const location = useLocation();
  const navigate = useNavigate();
  const { health, healthLoading, healthError, refreshHealth, toggleSidebar } = useAppStore(
    useShallow((state) => ({
      health: state.health,
      healthLoading: state.healthLoading,
      healthError: state.healthError,
      refreshHealth: state.refreshHealth,
      toggleSidebar: state.toggleSidebar,
    })),
  );
  const { isAuthenticated, user, logout } = useAuthStore(
    useShallow((state) => ({
      isAuthenticated: state.isAuthenticated,
      user: state.user,
      logout: state.logout,
    })),
  );

  const isHealthy = health?.status === 'UP' && health?.database === 'UP';

  const handleLogout = async () => {
    await logout();
    navigate('/login', { replace: true });
  };

  return (
    <header className="flex h-14 items-center justify-between border-b border-border-subtle bg-surface px-4">
      <div className="flex items-center gap-3">
        {showSidebarToggle && (
          <button
            type="button"
            onClick={toggleSidebar}
            aria-label="Toggle sidebar"
            className="rounded-md p-1.5 text-content-secondary hover:bg-panel hover:text-content-primary"
          >
            <PanelLeft className="h-4 w-4" />
          </button>
        )}

        <Link to="/" className="flex items-center gap-2.5">
          <div className="flex h-7 w-7 items-center justify-center rounded-md border border-accent-primary/40 bg-accent-primary/15 text-accent-primary">
            <Code2 className="h-4 w-4" />
          </div>
          <span className="text-sm font-semibold tracking-tight text-content-primary">
            ASTROCODE
          </span>
          <Badge variant="default" className="hidden sm:inline-flex font-mono text-[10px]">
            CHILL, PILL and CODE
          </Badge>
        </Link>

        <nav className="ml-4 hidden items-center gap-1 md:flex">
          <Link
            to="/"
            className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors ${
              location.pathname === '/'
                ? 'bg-panel text-content-primary'
                : 'text-content-secondary hover:text-content-primary'
            }`}
          >
            Overview
          </Link>
          {isAuthenticated && (
            <>
              <Link
                to="/dashboard"
                className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors ${
                  location.pathname.startsWith('/dashboard') || location.pathname.startsWith('/projects')
                    ? 'bg-panel text-content-primary'
                    : 'text-content-secondary hover:text-content-primary'
                }`}
              >
                Dashboard
              </Link>
              <Link
                to="/workspace"
                className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors ${
                  location.pathname.startsWith('/workspace')
                    ? 'bg-panel text-content-primary'
                    : 'text-content-secondary hover:text-content-primary'
                }`}
              >
                Workspace Shell
              </Link>
              <Link
                to="/profile"
                className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors ${
                  location.pathname.startsWith('/profile')
                    ? 'bg-panel text-content-primary'
                    : 'text-content-secondary hover:text-content-primary'
                }`}
              >
                Profile
              </Link>
            </>
          )}
        </nav>
      </div>

      <div className="flex items-center gap-2.5">
        <button
          type="button"
          onClick={() => void refreshHealth()}
          title="Refresh backend & database connectivity"
          className="hidden sm:inline-flex items-center gap-2 rounded-md border border-border-subtle bg-canvas px-2.5 py-1 text-xs transition-colors hover:border-border-strong"
        >
          <span
            className={`h-2 w-2 rounded-full ${
              healthLoading
                ? 'animate-pulse bg-status-warning'
                : isHealthy
                  ? 'bg-status-success'
                  : 'bg-status-error'
            }`}
          />
          <span className="font-mono text-[11px] text-content-secondary">
            {healthLoading
              ? 'Checking API...'
              : isHealthy
                ? 'API + DB: UP'
                : healthError
                  ? 'API: OFFLINE'
                  : 'API: DEGRADED'}
          </span>
          <RefreshCw
            className={`h-3 w-3 text-content-muted ${healthLoading ? 'animate-spin' : ''}`}
          />
        </button>

        {isAuthenticated && user ? (
          <div className="flex items-center gap-2">
            <Link
              to="/profile"
              className="inline-flex items-center gap-2 rounded-md border border-border-subtle bg-panel px-2.5 py-1 text-xs text-content-primary hover:border-border-strong"
            >
              <User className="h-3.5 w-3.5 text-accent-primary" />
              <span className="font-mono text-[11px]">@{user.username}</span>
            </Link>

            {location.pathname === '/' && (
              <Link to="/dashboard">
                <Button size="sm" leftIcon={<Terminal className="h-3.5 w-3.5" />}>
                  Open Dashboard
                </Button>
              </Link>
            )}

            <Button
              variant="ghost"
              size="sm"
              leftIcon={<LogOut className="h-3.5 w-3.5" />}
              onClick={() => void handleLogout()}
              aria-label="Sign out"
            >
              <span className="hidden sm:inline">Sign Out</span>
            </Button>
          </div>
        ) : (
          <div className="flex items-center gap-2">
            <Link to="/login">
              <Button variant="ghost" size="sm">
                Sign In
              </Button>
            </Link>
            <Link to="/register">
              <Button size="sm">Get Started</Button>
            </Link>
          </div>
        )}
      </div>
    </header>
  );
}
