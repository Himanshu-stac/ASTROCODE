import { Link, useLocation, useNavigate } from 'react-router-dom';
import { LogOut, Moon, PanelLeft, Sun, Terminal, User } from 'lucide-react';
import { useShallow } from 'zustand/react/shallow';
import { useAppStore } from '../../store/useAppStore';
import { useAuthStore } from '../../store/useAuthStore';
import { BrandLogo } from '../ui/BrandLogo';
import { Button } from '../ui/Button';
import { NotificationBell } from '../notification/NotificationBell';

interface NavbarProps {
  showSidebarToggle?: boolean;
  onMobileSidebarToggle?: () => void;
}

export function Navbar({ showSidebarToggle = false, onMobileSidebarToggle }: NavbarProps) {
  const location = useLocation();
  const navigate = useNavigate();
  const { uiTheme, toggleUiTheme, toggleSidebar } = useAppStore(
    useShallow((state) => ({
      uiTheme: state.uiTheme,
      toggleUiTheme: state.toggleUiTheme,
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

  const handleLogout = async () => {
    await logout();
    navigate('/login', { replace: true });
  };

  return (
    <header className="sticky top-0 z-30 flex h-14 shrink-0 items-center justify-between border-b border-border-subtle bg-surface/90 px-4 backdrop-blur-md">
      <div className="flex items-center gap-3">
        {showSidebarToggle && (
          <button
            type="button"
            onClick={onMobileSidebarToggle ?? toggleSidebar}
            aria-label="Toggle sidebar"
            className="rounded-md p-1.5 text-content-secondary transition-colors hover:bg-panel hover:text-content-primary"
          >
            <PanelLeft className="h-4 w-4" />
          </button>
        )}

        <Link to="/" className="focus:outline-none">
          <BrandLogo size="sm" />
        </Link>

        <nav aria-label="Primary navigation" className="ml-4 hidden items-center gap-1 md:flex">
          {!isAuthenticated ? (
            <>
              <a
                href="/#features"
                className="rounded-md px-3 py-1.5 text-xs font-medium text-content-secondary transition-colors hover:text-content-primary"
              >
                Features
              </a>
              <a
                href="/#how-it-works"
                className="rounded-md px-3 py-1.5 text-xs font-medium text-content-secondary transition-colors hover:text-content-primary"
              >
                How it works
              </a>
            </>
          ) : (
            <>
              <Link
                to="/dashboard"
                className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors ${
                  location.pathname === '/dashboard'
                    ? 'bg-panel text-content-primary'
                    : 'text-content-secondary hover:text-content-primary'
                }`}
              >
                Dashboard
              </Link>
              <Link
                to="/dashboard?tab=projects"
                className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors ${
                  location.pathname.startsWith('/projects')
                    ? 'bg-panel text-content-primary'
                    : 'text-content-secondary hover:text-content-primary'
                }`}
              >
                Projects
              </Link>
              <Link
                to="/dashboard?tab=rooms"
                className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors ${
                  location.pathname.startsWith('/rooms')
                    ? 'bg-panel text-content-primary'
                    : 'text-content-secondary hover:text-content-primary'
                }`}
              >
                Rooms
              </Link>
              <Link
                to="/dashboard?tab=interviews"
                className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors ${
                  location.pathname.startsWith('/interviews')
                    ? 'bg-panel text-content-primary'
                    : 'text-content-secondary hover:text-content-primary'
                }`}
              >
                Interviews
              </Link>
            </>
          )}
        </nav>
      </div>

      <div className="flex items-center gap-2">
        <button
          type="button"
          onClick={toggleUiTheme}
          aria-label={uiTheme === 'dark' ? 'Switch to light theme' : 'Switch to dark theme'}
          title={uiTheme === 'dark' ? 'Switch to light theme' : 'Switch to dark theme'}
          className="inline-flex h-8 w-8 items-center justify-center rounded-md border border-border-subtle bg-canvas text-content-secondary transition-colors hover:border-border-strong hover:text-content-primary"
        >
          {uiTheme === 'dark' ? <Sun className="h-3.5 w-3.5" /> : <Moon className="h-3.5 w-3.5" />}
        </button>

        {isAuthenticated && user ? (
          <div className="flex items-center gap-2">
            <NotificationBell
              onOpenNotificationsPage={() => navigate('/dashboard?tab=notifications')}
              onOpenInvitationsPage={() => navigate('/dashboard?tab=invitations')}
            />
            <Link
              to="/profile"
              className="hidden items-center gap-2 rounded-md border border-border-subtle bg-canvas px-2.5 py-1.5 text-xs text-content-primary transition-colors hover:border-border-strong sm:inline-flex"
            >
              <User className="h-3.5 w-3.5 text-accent-primary" />
              <span className="font-mono text-[11px]">@{user.username}</span>
            </Link>

            {location.pathname === '/' && (
              <Link to="/dashboard">
                <Button size="sm" leftIcon={<Terminal className="h-3.5 w-3.5" />}>
                  <span className="sm:hidden">Dashboard</span>
                  <span className="hidden sm:inline">Open Dashboard</span>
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
                Sign in
              </Button>
            </Link>
            <Link to="/register">
              <Button size="sm">Get started</Button>
            </Link>
          </div>
        )}
      </div>
    </header>
  );
}
