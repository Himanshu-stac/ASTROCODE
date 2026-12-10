import { useEffect, useState, type FormEvent } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { AlertCircle, CheckCircle2, Eye, EyeOff, Lock, ShieldCheck } from 'lucide-react';
import { ResendVerificationForm } from '../components/auth/ResendVerificationForm';
import { Navbar } from '../components/layout/Navbar';
import { Button } from '../components/ui/Button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '../components/ui/Card';
import { Input } from '../components/ui/Input';
import { extractApiError, previewVerificationToken, verifyEmailAddress } from '../lib/api';
import type { VerificationPreviewResponse } from '../types/api';

export function VerifyEmailPage() {
  const [searchParams] = useSearchParams();
  const token = searchParams.get('token')?.trim() ?? '';

  const [loadingPreview, setLoadingPreview] = useState(true);
  const [preview, setPreview] = useState<VerificationPreviewResponse | null>(null);
  const [previewError, setPreviewError] = useState<string | null>(null);

  const [mode, setMode] = useState<'confirm' | 'reset'>('confirm');
  const [password, setPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmNewPassword, setConfirmNewPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);

  const [verifying, setVerifying] = useState(false);
  const [verifyError, setVerifyError] = useState<string | null>(null);
  const [verifiedMessage, setVerifiedMessage] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    if (!token) {
      setLoadingPreview(false);
      setPreviewError('Verification token is missing from the link.');
      return;
    }

    setLoadingPreview(true);
    setPreviewError(null);
    previewVerificationToken(token)
      .then((res) => {
        if (!active) return;
        setPreview(res);
      })
      .catch((err) => {
        if (!active) return;
        setPreviewError(extractApiError(err).message);
      })
      .finally(() => {
        if (active) setLoadingPreview(false);
      });

    return () => {
      active = false;
    };
  }, [token]);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setVerifyError(null);

    if (mode === 'confirm' && !password) {
      setVerifyError('Enter the password you used to register.');
      return;
    }
    if (mode === 'reset') {
      if (!/^(?=.*[A-Za-z])(?=.*\d).{8,100}$/.test(newPassword)) {
        setVerifyError('Password must be 8-100 characters and include at least one letter and one number.');
        return;
      }
      if (newPassword !== confirmNewPassword) {
        setVerifyError('Passwords do not match.');
        return;
      }
    }

    setVerifying(true);
    try {
      const res = await verifyEmailAddress(
        mode === 'confirm'
          ? { token, password }
          : { token, newPassword },
      );
      setVerifiedMessage(res.message);
    } catch (err) {
      setVerifyError(extractApiError(err).message);
    } finally {
      setVerifying(false);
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
            <CardTitle className="text-lg">
              {verifiedMessage
                ? 'Email verified'
                : preview?.alreadyUsed
                  ? 'Email already verified'
                  : 'Confirm email verification'}
            </CardTitle>
            <CardDescription>
              {preview?.maskedEmail
                ? `Verifying account email ${preview.maskedEmail}`
                : 'Complete verification to activate your ASTROCODE account.'}
            </CardDescription>
          </CardHeader>

          <CardContent className="space-y-4">
            {loadingPreview ? (
              <div className="space-y-2 py-4">
                <div className="h-4 w-3/4 animate-pulse rounded bg-panel" />
                <div className="h-9 w-full animate-pulse rounded bg-panel" />
              </div>
            ) : verifiedMessage ? (
              <div className="space-y-4">
                <div
                  role="status"
                  className="flex items-start gap-2 rounded-md border border-status-success/40 bg-status-success/10 px-3 py-2.5 text-xs text-status-success"
                >
                  <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
                  <span>{verifiedMessage}</span>
                </div>
                <Link to="/login" className="block">
                  <Button className="w-full">Continue to Sign in</Button>
                </Link>
              </div>
            ) : preview?.alreadyUsed ? (
              <div className="space-y-4">
                <div
                  role="status"
                  className="flex items-start gap-2 rounded-md border border-status-success/40 bg-status-success/10 px-3 py-2.5 text-xs text-status-success"
                >
                  <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
                  <span>{preview.message}</span>
                </div>
                <Link to="/login" className="block">
                  <Button className="w-full">Go to Sign in</Button>
                </Link>
              </div>
            ) : preview && preview.valid ? (
              <form onSubmit={handleSubmit} className="space-y-4" noValidate>
                <p className="text-xs text-content-secondary">
                  For account protection, verify ownership by confirming your registration password or setting a new password.
                </p>

                {verifyError && (
                  <div
                    role="alert"
                    className="flex items-start gap-2 rounded-md border border-status-error/40 bg-status-error/10 px-3 py-2 text-xs text-status-error"
                  >
                    <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                    <span>{verifyError}</span>
                  </div>
                )}

                <div className="flex rounded-md border border-border-subtle bg-panel p-0.5 text-xs">
                  <button
                    type="button"
                    onClick={() => {
                      setMode('confirm');
                      setVerifyError(null);
                    }}
                    className={`flex-1 rounded px-2.5 py-1.5 font-medium transition-colors ${
                      mode === 'confirm'
                        ? 'bg-surface text-content-primary shadow-sm'
                        : 'text-content-secondary hover:text-content-primary'
                    }`}
                  >
                    Confirm password
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setMode('reset');
                      setVerifyError(null);
                    }}
                    className={`flex-1 rounded px-2.5 py-1.5 font-medium transition-colors ${
                      mode === 'reset'
                        ? 'bg-surface text-content-primary shadow-sm'
                        : 'text-content-secondary hover:text-content-primary'
                    }`}
                  >
                    Set new password
                  </button>
                </div>

                {mode === 'confirm' ? (
                  <div className="relative">
                    <Input
                      label="Registration password"
                      type={showPassword ? 'text' : 'password'}
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder="Enter your password"
                      leftIcon={<Lock className="h-3.5 w-3.5" />}
                      autoComplete="current-password"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword((v) => !v)}
                      aria-label={showPassword ? 'Hide password' : 'Show password'}
                      className="absolute right-2.5 top-[30px] text-content-muted hover:text-content-primary"
                    >
                      {showPassword ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
                    </button>
                  </div>
                ) : (
                  <div className="space-y-3">
                    <Input
                      label="New password"
                      type={showPassword ? 'text' : 'password'}
                      value={newPassword}
                      onChange={(e) => setNewPassword(e.target.value)}
                      placeholder="At least 8 characters with letters & numbers"
                      leftIcon={<Lock className="h-3.5 w-3.5" />}
                    />
                    <Input
                      label="Confirm new password"
                      type={showPassword ? 'text' : 'password'}
                      value={confirmNewPassword}
                      onChange={(e) => setConfirmNewPassword(e.target.value)}
                      placeholder="Re-enter your new password"
                      leftIcon={<Lock className="h-3.5 w-3.5" />}
                    />
                  </div>
                )}

                <Button type="submit" className="w-full" loading={verifying}>
                  Verify email address
                </Button>
              </form>
            ) : (
              <div className="space-y-4">
                <div
                  role="alert"
                  className="flex items-start gap-2 rounded-md border border-status-error/40 bg-status-error/10 px-3 py-2 text-xs text-status-error"
                >
                  <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                  <span>{previewError ?? preview?.message ?? 'This verification link is invalid or has expired.'}</span>
                </div>
                <ResendVerificationForm maskedEmail={preview?.maskedEmail ?? null} />
                <div className="text-center text-xs">
                  <Link to="/login" className="font-medium text-accent-primary hover:underline">
                    Return to Sign in
                  </Link>
                </div>
              </div>
            )}
          </CardContent>
        </Card>
      </main>
    </div>
  );
}
