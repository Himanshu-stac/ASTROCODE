import { lazy, Suspense, useEffect, useState, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { AlertCircle, ArrowLeft, CheckCircle2, LogOut, Shield, UserCheck } from 'lucide-react';
import { ResendVerificationForm } from '../components/auth/ResendVerificationForm';
import { Navbar } from '../components/layout/Navbar';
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
import { useAuthStore } from '../store/useAuthStore';

const GitHubSettingsCard = lazy(() =>
  import('../components/github/GitHubSettingsCard').then((m) => ({
    default: m.GitHubSettingsCard,
  })),
);

export function ProfilePage() {
  const navigate = useNavigate();
  const { user, loading, error, fieldErrors, updateProfile, logout, clearError } = useAuthStore();

  const [fullName, setFullName] = useState(user?.fullName ?? '');
  const [username, setUsername] = useState(user?.username ?? '');
  const [bio, setBio] = useState(user?.bio ?? '');
  const [avatarUrl, setAvatarUrl] = useState(user?.avatarUrl ?? '');
  const [successMessage, setSuccessMessage] = useState<string | null>(null);
  const [localErrors, setLocalErrors] = useState<Record<string, string>>({});

  useEffect(() => {
    clearError();
  }, [clearError]);

  useEffect(() => {
    if (user) {
      setFullName(user.fullName);
      setUsername(user.username);
      setBio(user.bio ?? '');
      setAvatarUrl(user.avatarUrl ?? '');
    }
  }, [user]);

  const validate = () => {
    const next: Record<string, string> = {};
    if (fullName.trim().length < 2) {
      next.fullName = 'Full name must be at least 2 characters';
    }
    if (!/^[a-zA-Z0-9_-]{3,50}$/.test(username.trim())) {
      next.username = 'Username must be 3-50 characters (letters, numbers, _, -)';
    }
    if (bio.length > 500) {
      next.bio = 'Bio must not exceed 500 characters';
    }
    if (avatarUrl.trim() && !/^https?:\/\/.+/.test(avatarUrl.trim())) {
      next.avatarUrl = 'Avatar URL must start with http:// or https://';
    }
    setLocalErrors(next);
    return Object.keys(next).length === 0;
  };

  const handleSave = async (e: FormEvent) => {
    e.preventDefault();
    setSuccessMessage(null);
    if (!validate()) return;
    const ok = await updateProfile({
      fullName: fullName.trim(),
      username: username.trim(),
      bio: bio.trim(),
      avatarUrl: avatarUrl.trim(),
    });
    if (ok) {
      setSuccessMessage('Profile updated successfully.');
    }
  };

  const handleLogout = async () => {
    await logout();
    navigate('/login', { replace: true });
  };

  if (!user) return null;

  return (
    <div className="min-h-screen bg-canvas text-content-primary">
      <Navbar />

      <main className="mx-auto max-w-3xl px-6 py-10 space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <Link to="/dashboard">
              <Button variant="ghost" size="sm" leftIcon={<ArrowLeft className="h-3.5 w-3.5" />}>
                Back to Dashboard
              </Button>
            </Link>
            <div>
              <h1 className="text-xl font-semibold text-content-primary">Developer Profile</h1>
              <p className="text-xs text-content-secondary">
                Manage your ASTROCODE account identity and inspect assigned roles.
              </p>
            </div>
          </div>

          <Button
            variant="danger"
            size="sm"
            leftIcon={<LogOut className="h-3.5 w-3.5" />}
            onClick={() => void handleLogout()}
          >
            Sign Out
          </Button>
        </div>

        <Card variant="surface">
          <CardHeader className="flex flex-row items-center justify-between">
            <div className="flex items-center gap-3">
              <div className="flex h-11 w-11 items-center justify-center rounded-full border border-accent-primary/40 bg-accent-primary/15 text-sm font-semibold text-accent-primary">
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
              <Badge variant={user.emailVerified ? 'success' : 'warning'}>
                {user.emailVerified ? 'Email Verified' : 'Email Unverified'}
              </Badge>
              {user.roles.map((role) => (
                <Badge key={role} variant="accent">
                  <Shield className="h-3 w-3" />
                  {role}
                </Badge>
              ))}
            </div>
          </CardHeader>

          <form onSubmit={handleSave} noValidate>
            <CardContent className="space-y-4">
              {error && (
                <div
                  role="alert"
                  className="flex items-start gap-2 rounded-md border border-status-error/40 bg-status-error/10 p-3 text-xs text-status-error"
                >
                  <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                  <span>{error}</span>
                </div>
              )}

              {successMessage && (
                <div
                  role="status"
                  className="flex items-start gap-2 rounded-md border border-status-success/40 bg-status-success/10 p-3 text-xs text-status-success"
                >
                  <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
                  <span>{successMessage}</span>
                </div>
              )}

              <div className="grid gap-4 sm:grid-cols-2">
                <Input
                  label="Full Name"
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  error={localErrors.fullName || fieldErrors.fullName}
                />
                <Input
                  label="Username"
                  value={username}
                  onChange={(e) => setUsername(e.target.value)}
                  error={localErrors.username || fieldErrors.username}
                />
              </div>

              <Input
                label="Email Address"
                value={user.email}
                disabled
                hint="Account email is tied to your login credentials."
              />

              <div className="flex flex-col gap-1.5">
                <label htmlFor="profile-bio" className="text-xs font-medium text-content-secondary">
                  Bio
                </label>
                <textarea
                  id="profile-bio"
                  rows={3}
                  value={bio}
                  onChange={(e) => setBio(e.target.value)}
                  placeholder="Tell collaborators about your stack or role..."
                  className="w-full rounded-md border border-border-subtle bg-canvas p-3 text-sm text-content-primary placeholder:text-content-muted focus:border-accent-primary focus:outline-none focus:ring-2 focus:ring-accent-primary/50"
                />
                {(localErrors.bio || fieldErrors.bio) && (
                  <p className="text-xs text-status-error">{localErrors.bio || fieldErrors.bio}</p>
                )}
              </div>

              <Input
                label="Avatar URL"
                placeholder="https://avatars.githubusercontent.com/u/..."
                value={avatarUrl}
                onChange={(e) => setAvatarUrl(e.target.value)}
                error={localErrors.avatarUrl || fieldErrors.avatarUrl}
              />
            </CardContent>

            <CardFooter className="justify-between">
              <span className="inline-flex items-center gap-1.5 text-[11px] text-content-muted">
                <UserCheck className="h-3.5 w-3.5 text-status-success" />
                Member since {new Date(user.createdAt).toLocaleDateString()}
              </span>
              <Button type="submit" loading={loading}>
                Save Profile
              </Button>
            </CardFooter>
          </form>
        </Card>

        {!user.emailVerified && (
          <Card variant="surface">
            <CardHeader>
              <CardTitle className="text-base">Verify your email address</CardTitle>
              <CardDescription>
                Verify {user.email} to confirm ownership of your account and accept email-based collaboration invitations.
              </CardDescription>
            </CardHeader>
            <CardContent>
              <ResendVerificationForm
                defaultEmail={user.email}
                allowEmailCorrection={false}
              />
            </CardContent>
          </Card>
        )}

        <ErrorBoundary compact fallbackTitle="GitHub settings failed to load">
          <Suspense fallback={<PanelLoader label="Loading GitHub settings..." />}>
            <GitHubSettingsCard />
          </Suspense>
        </ErrorBoundary>
      </main>
    </div>
  );
}
