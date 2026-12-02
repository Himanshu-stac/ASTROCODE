import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { AlertCircle, ArrowLeft, Loader2, Radio } from 'lucide-react';
import { extractApiError } from '../lib/api';
import { useRoomStore } from '../store/useRoomStore';
import { Button } from '../components/ui/Button';

export function JoinRoomByInvitePage() {
  const { token } = useParams<{ token: string }>();
  const navigate = useNavigate();
  const { joinRoom } = useRoomStore();
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!token) {
      setError('Invalid invitation link.');
      return;
    }

    let cancelled = false;
    void joinRoom({ inviteToken: token })
      .then((detail) => {
        if (!cancelled) {
          navigate(`/rooms/${detail.room.id}`, { replace: true });
        }
      })
      .catch((err) => {
        if (!cancelled) {
          setError(extractApiError(err).message);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [joinRoom, navigate, token]);

  return (
    <div className="flex min-h-screen items-center justify-center bg-canvas px-4 text-content-primary">
      <div className="w-full max-w-md rounded-panel border border-border-subtle bg-surface p-6 text-center shadow-xl">
        <div className="mx-auto mb-4 flex h-11 w-11 items-center justify-center rounded-full border border-accent-primary/30 bg-accent-primary/15 text-accent-primary">
          {error ? <AlertCircle className="h-5 w-5 text-status-error" /> : <Radio className="h-5 w-5" />}
        </div>

        <h1 className="text-base font-semibold">
          {error ? 'Unable to Join Coding Room' : 'Joining Coding Room...'}
        </h1>

        {error ? (
          <>
            <p role="alert" className="mt-2 text-xs text-status-error">
              {error}
            </p>
            <div className="mt-5 flex justify-center gap-2">
              <Link to="/dashboard">
                <Button size="sm" leftIcon={<ArrowLeft className="h-3.5 w-3.5" />}>
                  Back to Dashboard
                </Button>
              </Link>
            </div>
          </>
        ) : (
          <div className="mt-3 flex items-center justify-center gap-2 text-xs text-content-secondary">
            <Loader2 className="h-4 w-4 animate-spin text-accent-primary" />
            <span>Verifying invitation token and loading room permissions...</span>
          </div>
        )}
      </div>
    </div>
  );
}
