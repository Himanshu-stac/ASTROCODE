import { useEffect, useState, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { AlertCircle, AtSign, Code2, Eye, EyeOff, Lock, Mail, User } from 'lucide-react';
import { Navbar } from '../components/layout/Navbar';
import { Button } from '../components/ui/Button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '../components/ui/Card';
import { Input } from '../components/ui/Input';
import { useAuthStore } from '../store/useAuthStore';

export function RegisterPage() {
  const navigate = useNavigate();
  const { register, loading, error, fieldErrors, isAuthenticated, clearError } = useAuthStore();

  const [fullName, setFullName] = useState('');
  const [username, setUsername] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [localErrors, setLocalErrors] = useState<Record<string, string>>({});

  useEffect(() => {
    clearError();
  }, [clearError]);

  useEffect(() => {
    if (isAuthenticated) {
      navigate('/dashboard', { replace: true });
    }
  }, [isAuthenticated, navigate]);

  const validate = () => {
    const next: Record<string, string> = {};
    if (fullName.trim().length < 2) {
      next.fullName = 'Full name must be at least 2 characters';
    }
    if (!/^[a-zA-Z0-9_-]{3,50}$/.test(username.trim())) {
      next.username = 'Username must be 3-50 characters (letters, numbers, _, -)';
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) {
      next.email = 'Enter a valid email address';
    }
    if (password.length < 8 || !/^(?=.*[A-Za-z])(?=.*\d).+$/.test(password)) {
      next.password = 'Password must be at least 8 characters and include a letter and a number';
    }
    if (password !== confirmPassword) {
      next.confirmPassword = 'Passwords do not match';
    }
    setLocalErrors(next);
    return Object.keys(next).length === 0;
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!validate()) return;
    const ok = await register({
      fullName: fullName.trim(),
      username: username.trim(),
      email: email.trim(),
      password,
    });
    if (ok) {
      navigate('/dashboard', { replace: true });
    }
  };

  return (
    <div className="min-h-screen bg-canvas text-content-primary flex flex-col">
      <Navbar />

      <div className="flex flex-1 items-center justify-center px-4 py-10">
        <div className="w-full max-w-md space-y-6">
          <div className="flex flex-col items-center text-center">
            <div className="flex h-10 w-10 items-center justify-center rounded-lg border border-accent-primary/40 bg-accent-primary/15 text-accent-primary">
              <Code2 className="h-5 w-5" />
            </div>
            <h1 className="mt-4 text-xl font-semibold text-content-primary">Create your ASTROCODE account</h1>
            <p className="mt-1 text-xs text-content-secondary">
              CHILL, PILL and CODE — start collaborating in real-time coding workspaces.
            </p>
          </div>

          <Card variant="surface">
            <CardHeader>
              <CardTitle>Developer Registration</CardTitle>
              <CardDescription>All fields are validated on both client and server</CardDescription>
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
                  label="Full Name"
                  placeholder="Alex Mercer"
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  error={localErrors.fullName || fieldErrors.fullName}
                  leftIcon={<User className="h-4 w-4" />}
                  autoComplete="name"
                />

                <Input
                  label="Username"
                  placeholder="alex_dev"
                  value={username}
                  onChange={(e) => setUsername(e.target.value)}
                  error={localErrors.username || fieldErrors.username}
                  leftIcon={<AtSign className="h-4 w-4" />}
                  autoComplete="username"
                />

                <Input
                  label="Email"
                  type="email"
                  placeholder="alex@astrocode.dev"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  error={localErrors.email || fieldErrors.email}
                  leftIcon={<Mail className="h-4 w-4" />}
                  autoComplete="email"
                />

                <Input
                  label="Password"
                  type={showPassword ? 'text' : 'password'}
                  placeholder="Minimum 8 chars with letters & numbers"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  error={localErrors.password || fieldErrors.password}
                  leftIcon={<Lock className="h-4 w-4" />}
                  autoComplete="new-password"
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

                <Input
                  label="Confirm Password"
                  type={showConfirmPassword ? 'text' : 'password'}
                  placeholder="Re-enter your password"
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  error={localErrors.confirmPassword}
                  leftIcon={<Lock className="h-4 w-4" />}
                  autoComplete="new-password"
                  rightSlot={
                    <button
                      type="button"
                      onClick={() => setShowConfirmPassword((prev) => !prev)}
                      aria-label={showConfirmPassword ? 'Hide confirm password' : 'Show confirm password'}
                      className="rounded p-1 text-content-muted hover:text-content-primary"
                    >
                      {showConfirmPassword ? (
                        <EyeOff className="h-4 w-4" />
                      ) : (
                        <Eye className="h-4 w-4" />
                      )}
                    </button>
                  }
                />

                <Button type="submit" loading={loading} className="w-full">
                  Create Account
                </Button>
              </form>

              <p className="mt-5 text-center text-xs text-content-secondary">
                Already have an account?{' '}
                <Link to="/login" className="font-medium text-accent-primary hover:underline">
                  Sign in
                </Link>
              </p>
            </CardContent>
          </Card>
        </div>
      </div>
    </div>
  );
}
