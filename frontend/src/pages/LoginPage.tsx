import { useEffect, useState, type FormEvent } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { AlertCircle, Code2, Eye, EyeOff, Lock, Mail } from 'lucide-react';
import { Navbar } from '../components/layout/Navbar';
import { Button } from '../components/ui/Button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '../components/ui/Card';
import { Input } from '../components/ui/Input';
import { useAuthStore } from '../store/useAuthStore';

export function LoginPage() {
  const navigate = useNavigate();
  const location = useLocation();
  const from = (location.state as { from?: { pathname?: string } } | null)?.from?.pathname || '/dashboard';

  const { login, loading, error, isAuthenticated, clearError } = useAuthStore();

  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [localErrors, setLocalErrors] = useState<Record<string, string>>({});

  useEffect(() => {
    clearError();
  }, [clearError]);

  useEffect(() => {
    if (isAuthenticated) {
      navigate(from, { replace: true });
    }
  }, [isAuthenticated, navigate, from]);

  const validate = () => {
    const next: Record<string, string> = {};
    if (!identifier.trim()) {
      next.identifier = 'Email or username is required';
    }
    if (!password) {
      next.password = 'Password is required';
    }
    setLocalErrors(next);
    return Object.keys(next).length === 0;
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!validate()) return;
    const ok = await login({ identifier: identifier.trim(), password });
    if (ok) {
      navigate(from, { replace: true });
    }
  };

  return (
    <div className="min-h-screen bg-canvas text-content-primary flex flex-col">
      <Navbar />

      <div className="flex flex-1 items-center justify-center px-4 py-12">
        <div className="w-full max-w-md space-y-6">
          <div className="flex flex-col items-center text-center">
            <div className="flex h-10 w-10 items-center justify-center rounded-lg border border-accent-primary/40 bg-accent-primary/15 text-accent-primary">
              <Code2 className="h-5 w-5" />
            </div>
            <h1 className="mt-4 text-xl font-semibold text-content-primary">Sign in to ASTROCODE</h1>
            <p className="mt-1 text-xs text-content-secondary">
              CHILL, PILL and CODE — access your collaborative workspaces, rooms, and profile.
            </p>
          </div>

          <Card variant="surface">
            <CardHeader>
              <CardTitle>Developer Sign In</CardTitle>
              <CardDescription>Use your email address or username</CardDescription>
            </CardHeader>
            <CardContent>
              <form onSubmit={handleSubmit} className="space-y-4" noValidate>
                {error && (
                  <div
                    role="alert"
                    className="flex items-start gap-2 rounded-md border border-status-error/40 bg-status-error/10 p-3 text-xs text-status-error"
                  >
                    <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                    <span>{error}</span>
                  </div>
                )}

                <Input
                  label="Email or Username"
                  placeholder="alex@astrocode.dev or alex_dev"
                  value={identifier}
                  onChange={(e) => setIdentifier(e.target.value)}
                  error={localErrors.identifier}
                  leftIcon={<Mail className="h-4 w-4" />}
                  autoComplete="username"
                />

                <Input
                  label="Password"
                  type={showPassword ? 'text' : 'password'}
                  placeholder="Enter your password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  error={localErrors.password}
                  leftIcon={<Lock className="h-4 w-4" />}
                  autoComplete="current-password"
                  rightSlot={
                    <button
                      type="button"
                      onClick={() => setShowPassword((prev) => !prev)}
                      aria-label={showPassword ? 'Hide password' : 'Show password'}
                      className="rounded p-1 text-content-muted hover:text-content-primary"
                    >
                      {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                    </button>
                  }
                />

                <Button type="submit" loading={loading} className="w-full">
                  Sign In
                </Button>
              </form>

              <p className="mt-5 text-center text-xs text-content-secondary">
                Don&apos;t have an account?{' '}
                <Link to="/register" className="font-medium text-accent-primary hover:underline">
                  Create one
                </Link>
              </p>
            </CardContent>
          </Card>
        </div>
      </div>
    </div>
  );
}
