import { useEffect, useState, type FormEvent } from 'react';
import { AlertCircle, CheckCircle2, Clock, Mail, RefreshCw } from 'lucide-react';
import {
  correctUnverifiedEmail,
  extractApiError,
  resendVerificationEmail,
} from '../../lib/api';
import { Button } from '../ui/Button';
import { Input } from '../ui/Input';

interface ResendVerificationFormProps {
  defaultEmail?: string;
  maskedEmail?: string | null;
  initialCooldownSeconds?: number;
  allowEmailCorrection?: boolean;
  onEmailUpdated?: (maskedEmail: string | null) => void;
}

export function ResendVerificationForm({
  defaultEmail = '',
  maskedEmail = null,
  initialCooldownSeconds = 0,
  allowEmailCorrection = true,
  onEmailUpdated,
}: ResendVerificationFormProps) {
  const [email, setEmail] = useState(defaultEmail);
  const [cooldown, setCooldown] = useState(Math.max(0, initialCooldownSeconds));
  const [submitting, setSubmitting] = useState(false);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const [showCorrectEmail, setShowCorrectEmail] = useState(false);
  const [identifier, setIdentifier] = useState(defaultEmail);
  const [password, setPassword] = useState('');
  const [newEmail, setNewEmail] = useState('');
  const [correcting, setCorrecting] = useState(false);

  useEffect(() => {
    if (defaultEmail && !email) {
      setEmail(defaultEmail);
      setIdentifier(defaultEmail);
    }
  }, [defaultEmail, email]);

  useEffect(() => {
    if (cooldown <= 0) return;
    const timer = window.setInterval(() => {
      setCooldown((prev) => (prev <= 1 ? 0 : prev - 1));
    }, 1000);
    return () => window.clearInterval(timer);
  }, [cooldown]);

  const handleResend = async (e: FormEvent) => {
    e.preventDefault();
    if (cooldown > 0) return;
    const trimmed = email.trim();
    if (!trimmed) {
      setErrorMessage('Enter the email address associated with your registration.');
      return;
    }

    setSubmitting(true);
    setErrorMessage(null);
    setStatusMessage(null);
    try {
      const res = await resendVerificationEmail(trimmed);
      setStatusMessage(res.message);
      setCooldown(res.cooldownSeconds || 60);
      if (onEmailUpdated && res.maskedEmail) {
        onEmailUpdated(res.maskedEmail);
      }
    } catch (err) {
      const parsed = extractApiError(err);
      setErrorMessage(parsed.message);
      const match = parsed.message.match(/(\d+)\s*seconds?/i);
      if (match) {
        setCooldown(Number(match[1]));
      }
    } finally {
      setSubmitting(false);
    }
  };

  const handleCorrectEmail = async (e: FormEvent) => {
    e.preventDefault();
    if (!identifier.trim() || !password || !newEmail.trim()) {
      setErrorMessage('Fill in your account email/username, password, and corrected email address.');
      return;
    }
    setCorrecting(true);
    setErrorMessage(null);
    setStatusMessage(null);
    try {
      const res = await correctUnverifiedEmail({
        identifier: identifier.trim(),
        password,
        newEmail: newEmail.trim(),
      });
      setEmail(newEmail.trim());
      setStatusMessage(res.message);
      setCooldown(res.cooldownSeconds || 60);
      setShowCorrectEmail(false);
      setPassword('');
      if (onEmailUpdated && res.maskedEmail) {
        onEmailUpdated(res.maskedEmail);
      }
    } catch (err) {
      setErrorMessage(extractApiError(err).message);
    } finally {
      setCorrecting(false);
    }
  };

  return (
    <div className="space-y-4">
      {maskedEmail && (
        <p className="text-xs text-content-secondary">
          Target address: <span className="font-mono font-medium text-content-primary">{maskedEmail}</span>
        </p>
      )}

      {statusMessage && (
        <div
          role="status"
          className="flex items-start gap-2 rounded-md border border-status-success/40 bg-status-success/10 px-3 py-2 text-xs text-status-success"
        >
          <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0" />
          <span>{statusMessage}</span>
        </div>
      )}

      {errorMessage && (
        <div
          role="alert"
          className="flex items-start gap-2 rounded-md border border-status-error/40 bg-status-error/10 px-3 py-2 text-xs text-status-error"
        >
          <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
          <span>{errorMessage}</span>
        </div>
      )}

      <form onSubmit={handleResend} className="space-y-3" noValidate>
        <Input
          label="Email address"
          type="email"
          name="resendEmail"
          placeholder="you@domain.com"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          leftIcon={<Mail className="h-3.5 w-3.5" />}
        />

        <Button
          type="submit"
          variant="secondary"
          className="w-full"
          disabled={cooldown > 0}
          loading={submitting}
          leftIcon={cooldown > 0 ? <Clock className="h-3.5 w-3.5" /> : <RefreshCw className="h-3.5 w-3.5" />}
        >
          {cooldown > 0 ? `Resend available in ${cooldown}s` : 'Resend verification email'}
        </Button>
      </form>

      {allowEmailCorrection && (
        <div className="border-t border-border-subtle pt-3">
          <button
            type="button"
            onClick={() => setShowCorrectEmail((v) => !v)}
            className="text-xs font-medium text-accent-primary hover:underline"
          >
            {showCorrectEmail ? 'Hide email recovery' : 'Entered the wrong email address? Update unverified email'}
          </button>

          {showCorrectEmail && (
            <form onSubmit={handleCorrectEmail} className="mt-3 space-y-2.5 rounded-panel border border-border-subtle bg-panel/60 p-3">
              <Input
                label="Current email or username"
                value={identifier}
                onChange={(e) => setIdentifier(e.target.value)}
                placeholder="username or previous email"
              />
              <Input
                label="Account password"
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Confirm your registration password"
              />
              <Input
                label="New email address"
                type="email"
                value={newEmail}
                onChange={(e) => setNewEmail(e.target.value)}
                placeholder="corrected@domain.com"
              />
              <Button type="submit" size="sm" className="w-full" loading={correcting}>
                Update email &amp; resend link
              </Button>
            </form>
          )}
        </div>
      )}
    </div>
  );
}
