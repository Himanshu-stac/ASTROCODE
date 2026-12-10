import { useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { ArrowLeft, MailCheck } from 'lucide-react';
import { ResendVerificationForm } from '../components/auth/ResendVerificationForm';
import { Navbar } from '../components/layout/Navbar';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '../components/ui/Card';
import { useAuthStore } from '../store/useAuthStore';

export function CheckEmailPage() {
  const location = useLocation();
  const state = (location.state as { email?: string; maskedEmail?: string; message?: string } | null) ?? null;
  const pendingVerification = useAuthStore((s) => s.pendingVerification);

  const initialEmail = state?.email ?? pendingVerification?.email ?? '';
  const [maskedEmail, setMaskedEmail] = useState<string | null>(
    state?.maskedEmail ?? pendingVerification?.maskedEmail ?? null,
  );
  const introMessage =
    state?.message ??
    pendingVerification?.message ??
    'We sent a single-use verification link to your email address. Open the link and confirm your account to activate ASTROCODE access.';

  return (
    <div className="min-h-screen bg-canvas text-content-primary">
      <Navbar />
      <main className="mx-auto flex max-w-md flex-col justify-center px-6 py-12">
        <Card>
          <CardHeader>
            <div className="mb-3 flex h-10 w-10 items-center justify-center rounded-full border border-accent-primary/30 bg-accent-primary/15 text-accent-primary">
              <MailCheck className="h-5 w-5" />
            </div>
            <CardTitle className="text-lg">Check your email</CardTitle>
            <CardDescription>{introMessage}</CardDescription>
          </CardHeader>

          <CardContent className="space-y-4">
            <ResendVerificationForm
              defaultEmail={initialEmail}
              maskedEmail={maskedEmail}
              onEmailUpdated={(nextMasked) => setMaskedEmail(nextMasked)}
            />

            <div className="border-t border-border-subtle pt-3 text-center text-xs text-content-secondary">
              <Link
                to="/login"
                className="inline-flex items-center gap-1.5 font-medium text-accent-primary hover:underline"
              >
                <ArrowLeft className="h-3.5 w-3.5" />
                Back to Sign in
              </Link>
            </div>
          </CardContent>
        </Card>
      </main>
    </div>
  );
}
