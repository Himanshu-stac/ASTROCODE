import { useState, type FormEvent } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { AlertCircle, CheckCircle2, Eye, EyeOff, Lock, ShieldCheck } from 'lucide-react';
import { Navbar } from '../components/layout/Navbar';
import { Button } from '../components/ui/Button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '../components/ui/Card';
import { Input } from '../components/ui/Input';
import { extractApiError, resetPasswordRequest } from '../lib/api';

export function ResetPasswordPage() {
  const [searchParams] = useSearchParams();
  const token = searchParams.get('token')?.trim() ?? '';

  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPasswords, setShowPasswords] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setErrorMessage(null);

    if (!token) {
      setErrorMessage('Reset token is missing from the URL. Request a new password reset email.');
      return;
    }
    if (!/^(?=.*[A-Za-z])(?=.*\d).{8,100}$/.test(newPassword)) {
      setErrorMessage('Password must be 8-100 characters and include at least one letter and one number.');
      return;
    }
    if (newPassword !== confirmPassword) {
      setErrorMessage('Password confirmation does not match.');
      return;
    }

    setSubmitting(true);
    try {
      const res = await resetPasswordRequest({
        token,
        newPassword,
        confirmPassword,
      });
      setSuccessMessage(res.message);
    } catch (err) {
      setErrorMessage(extractApiError(err).message);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-canvas text-content-primary">
      <Navbar />
      <main className="mx-auto flex max-w-md flex-col justify-center px-6 py-12">
        <Card>
          <CardHeader>
            <div className="mb-3 flex h-10 w-10 items-center justify-center rounded-full border border-accent-primary/30 bg-accent-primary/15 text-accent-primary">
              <ShieldCheck className="h-5 w-5" />
            </div>
            <CardTitle className="text-lg">Choose a new password</CardTitle>
            <CardDescription>
              Updating your password signs out existing sessions across devices for security.
            </CardDescription>
          </CardHeader>

          <CardContent className="space-y-4">
            {successMessage ? (
              <div className="space-y-4">
                <div
                  role="status"
                  className="flex items-start gap-2 rounded-md border border-status-success/40 bg-status-success/10 px-3 py-2 text-xs text-status-success"
                >
                  <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                  <span>{successMessage}</span>
                </div>
                <Link to="/login" className="block">
                  <Button className="w-full">Sign in with new password</Button>
                </Link>
              </div>
            ) : (
              <form onSubmit={handleSubmit} className="space-y-4" noValidate>
                {errorMessage && (
                  <div
                    role="alert"
                    className="flex items-start gap-2 rounded-md border border-status-error/40 bg-status-error/10 px-3 py-2 text-xs text-status-error"
                  >
                    <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                    <span>{errorMessage}</span>
                  </div>
                )}

                <div className="relative">
                  <Input
                    label="New password"
                    type={showPasswords ? 'text' : 'password'}
                    name="newPassword"
                    value={newPassword}
                    onChange={(e) => setNewPassword(e.target.value)}
                    placeholder="At least 8 characters with letters & numbers"
                    leftIcon={<Lock className="h-3.5 w-3.5" />}
                    autoComplete="new-password"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPasswords((v) => !v)}
                    aria-label={showPasswords ? 'Hide passwords' : 'Show passwords'}
                    className="absolute right-2.5 top-[30px] text-content-muted hover:text-content-primary"
                  >
                    {showPasswords ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
                  </button>
                </div>

                <Input
                  label="Confirm new password"
                  type={showPasswords ? 'text' : 'password'}
                  name="confirmPassword"
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  placeholder="Re-enter new password"
                  leftIcon={<Lock className="h-3.5 w-3.5" />}
                  autoComplete="new-password"
                />

                <Button type="submit" className="w-full" loading={submitting}>
                  Update password
                </Button>

                <div className="text-center text-xs">
                  <Link to="/forgot-password" className="text-content-secondary hover:text-content-primary hover:underline">
                    Need a new reset link?
                  </Link>
                </div>
              </form>
            )}
          </CardContent>
        </Card>
      </main>
    </div>
  );
}
