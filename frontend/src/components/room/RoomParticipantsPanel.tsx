import { useState, type FormEvent } from 'react';
import {
  Check,
  Copy,
  Link2,
  Lock,
  Globe,
  Shield,
  Trash2,
  UserPlus,
  Users,
} from 'lucide-react';
import { extractApiError } from '../../lib/api';
import type {
  RoomInvitation,
  RoomParticipant,
  RoomRole,
  RoomSummary,
} from '../../types/api';
import { Badge } from '../ui/Badge';
import { Button } from '../ui/Button';
import { Input } from '../ui/Input';

interface RoomParticipantsPanelProps {
  room: RoomSummary;
  participants: RoomParticipant[];
  invitations: RoomInvitation[];
  currentUserId: string;
  onAddMember: (identifier: string, role: RoomRole) => Promise<void>;
  onUpdateRole: (memberId: string, role: RoomRole) => Promise<void>;
  onRemoveMember: (memberId: string) => Promise<void>;
  onCreateInvitation: (identifier: string | undefined, role: RoomRole) => Promise<RoomInvitation>;
}

const ASSIGNABLE_ROLES: RoomRole[] = ['EDITOR', 'VIEWER', 'INTERVIEWER'];

function roleVariant(role: RoomRole): 'accent' | 'cyan' | 'warning' | 'default' {
  switch (role) {
    case 'OWNER':
      return 'accent';
    case 'EDITOR':
      return 'cyan';
    case 'INTERVIEWER':
      return 'warning';
    default:
      return 'default';
  }
}

export function RoomParticipantsPanel({
  room,
  participants,
  invitations,
  currentUserId,
  onAddMember,
  onUpdateRole,
  onRemoveMember,
  onCreateInvitation,
}: RoomParticipantsPanelProps) {
  const isOwner = room.currentUserRole === 'OWNER';
  const isActive = room.status === 'ACTIVE';

  const [memberIdentifier, setMemberIdentifier] = useState('');
  const [memberRole, setMemberRole] = useState<RoomRole>('EDITOR');
  const [inviteIdentifier, setInviteIdentifier] = useState('');
  const [inviteRole, setInviteRole] = useState<RoomRole>('EDITOR');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const onlineCount = participants.filter((p) => p.online).length;

  const copyValue = async (key: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
    } catch {
      // Clipboard API may not exist in headless environments
    }
    setCopiedId(key);
    setTimeout(() => setCopiedId((curr) => (curr === key ? null : curr)), 2000);
  };

  const handleAddMember = async (e: FormEvent) => {
    e.preventDefault();
    if (!memberIdentifier.trim()) return;
    setSubmitting(true);
    setError(null);
    try {
      await onAddMember(memberIdentifier.trim(), memberRole);
      setMemberIdentifier('');
    } catch (err) {
      setError(extractApiError(err).message);
    } finally {
      setSubmitting(false);
    }
  };

  const handleCreateInvite = async (e: FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    setError(null);
    try {
      await onCreateInvitation(inviteIdentifier.trim() || undefined, inviteRole);
      setInviteIdentifier('');
    } catch (err) {
      setError(extractApiError(err).message);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="flex h-full flex-col overflow-y-auto p-3 text-xs">
      {/* Room Metadata Card */}
      <div className="mb-3 space-y-2 rounded-md border border-border-subtle bg-canvas p-3">
        <div className="flex items-center justify-between gap-2">
          <span className="font-mono text-xs font-semibold text-content-primary">
            {room.roomCode}
          </span>
          <button
            type="button"
            onClick={() => void copyValue('code', room.roomCode)}
            className="inline-flex items-center gap-1 rounded border border-border-subtle px-2 py-0.5 text-[11px] text-content-secondary hover:bg-panel hover:text-content-primary"
          >
            {copiedId === 'code' ? (
              <Check className="h-3 w-3 text-status-success" />
            ) : (
              <Copy className="h-3 w-3" />
            )}
            {copiedId === 'code' ? 'Copied' : 'Copy Code'}
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <Badge variant={room.visibility === 'PRIVATE' ? 'default' : 'cyan'}>
            {room.visibility === 'PRIVATE' ? (
              <Lock className="h-3 w-3" />
            ) : (
              <Globe className="h-3 w-3" />
            )}
            {room.visibility}
          </Badge>
          <Badge variant={roleVariant(room.currentUserRole)}>
            <Shield className="h-3 w-3" />
            You: {room.currentUserRole}
          </Badge>
        </div>
      </div>

      {error && (
        <div
          role="alert"
          className="mb-3 rounded-md border border-status-error/40 bg-status-error/10 p-2.5 text-[11px] text-status-error"
        >
          {error}
        </div>
      )}

      {/* Participant List */}
      <div className="mb-4 space-y-2">
        <div className="flex items-center justify-between">
          <p className="flex items-center gap-1.5 font-semibold text-content-primary">
            <Users className="h-3.5 w-3.5 text-accent-primary" />
            Participants ({participants.length})
          </p>
          <span className="font-mono text-[11px] text-status-success">
            {onlineCount} online
          </span>
        </div>

        <div className="space-y-1.5">
          {participants.map((member) => {
            const isSelf = member.userId === currentUserId;
            return (
              <div
                key={member.id}
                className="flex items-center justify-between gap-2 rounded-md border border-border-subtle bg-canvas px-2.5 py-2"
              >
                <div className="flex min-w-0 items-center gap-2">
                  <span
                    title={member.online ? 'Online' : 'Offline'}
                    aria-label={`${member.username} ${member.online ? 'online' : 'offline'}`}
                    className={`h-2 w-2 shrink-0 rounded-full ${
                      member.online ? 'bg-status-success' : 'bg-content-muted/50'
                    }`}
                  />
                  <div className="min-w-0">
                    <p className="truncate font-medium text-content-primary">
                      {member.fullName}
                      {isSelf && (
                        <span className="ml-1 text-[10px] text-content-muted">(you)</span>
                      )}
                    </p>
                    <p className="truncate font-mono text-[10px] text-content-muted">
                      @{member.username} · {member.online ? 'Online' : 'Offline'}
                    </p>
                  </div>
                </div>

                <div className="flex items-center gap-1">
                  {isOwner && isActive && member.role !== 'OWNER' ? (
                    <select
                      aria-label={`Role for ${member.username}`}
                      value={member.role}
                      onChange={(e) =>
                        void onUpdateRole(member.id, e.target.value as RoomRole)
                      }
                      className="h-7 rounded border border-border-subtle bg-surface px-1.5 text-[11px] text-content-primary"
                    >
                      {ASSIGNABLE_ROLES.map((roleOpt) => (
                        <option key={roleOpt} value={roleOpt}>
                          {roleOpt}
                        </option>
                      ))}
                    </select>
                  ) : (
                    <Badge variant={roleVariant(member.role)}>{member.role}</Badge>
                  )}

                  {isOwner && isActive && member.role !== 'OWNER' && (
                    <button
                      type="button"
                      aria-label={`Remove ${member.username}`}
                      title={`Remove ${member.username}`}
                      onClick={() => void onRemoveMember(member.id)}
                      className="rounded p-1 text-content-muted hover:bg-status-error/15 hover:text-status-error"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Owner Controls: Direct Add + Invite Link Generator */}
      {isOwner && isActive && (
        <div className="space-y-3 border-t border-border-subtle pt-3">
          <form onSubmit={handleAddMember} className="space-y-2 rounded-md border border-border-subtle bg-canvas p-2.5">
            <p className="flex items-center gap-1.5 font-medium text-content-primary">
              <UserPlus className="h-3.5 w-3.5 text-accent-primary" />
              Add Collaborator Directly
            </p>
            <Input
              aria-label="Add room member identifier"
              placeholder="Username or email"
              value={memberIdentifier}
              onChange={(e) => setMemberIdentifier(e.target.value)}
            />
            <div className="flex gap-1.5">
              <select
                aria-label="New room member role"
                value={memberRole}
                onChange={(e) => setMemberRole(e.target.value as RoomRole)}
                className="h-8 flex-1 rounded-md border border-border-subtle bg-surface px-2 text-xs text-content-primary"
              >
                {ASSIGNABLE_ROLES.map((r) => (
                  <option key={r} value={r}>
                    {r}
                  </option>
                ))}
              </select>
              <Button type="submit" size="sm" loading={submitting}>
                Add
              </Button>
            </div>
          </form>

          <form onSubmit={handleCreateInvite} className="space-y-2 rounded-md border border-border-subtle bg-canvas p-2.5">
            <p className="flex items-center gap-1.5 font-medium text-content-primary">
              <Link2 className="h-3.5 w-3.5 text-accent-secondary" />
              Generate Invitation Link
            </p>
            <Input
              aria-label="Invite target identifier (optional)"
              placeholder="Optional: username or email"
              value={inviteIdentifier}
              onChange={(e) => setInviteIdentifier(e.target.value)}
            />
            <div className="flex gap-1.5">
              <select
                aria-label="Invitation role"
                value={inviteRole}
                onChange={(e) => setInviteRole(e.target.value as RoomRole)}
                className="h-8 flex-1 rounded-md border border-border-subtle bg-surface px-2 text-xs text-content-primary"
              >
                {ASSIGNABLE_ROLES.map((r) => (
                  <option key={r} value={r}>
                    {r}
                  </option>
                ))}
              </select>
              <Button type="submit" size="sm" variant="secondary" loading={submitting}>
                Create Invite
              </Button>
            </div>

            {invitations.length > 0 && (
              <div className="mt-2 space-y-1.5 border-t border-border-subtle pt-2">
                <p className="text-[11px] font-medium text-content-secondary">
                  Invitation Links ({invitations.length})
                </p>
                {invitations.slice(0, 5).map((inv) => {
                  const fullInviteUrl = `${window.location.origin}${inv.invitePath}`;
                  return (
                    <div
                      key={inv.id}
                      className="flex items-center justify-between gap-2 rounded border border-border-subtle bg-surface px-2 py-1.5"
                    >
                      <div className="min-w-0">
                        <p className="truncate font-mono text-[10px] text-content-primary">
                          {inv.role} {inv.invitedUsername ? `· @${inv.invitedUsername}` : '· Open link'}
                        </p>
                        <p className="truncate font-mono text-[10px] text-content-muted">
                          {inv.invitePath}
                        </p>
                      </div>
                      <button
                        type="button"
                        aria-label={`Copy invite ${inv.token}`}
                        onClick={() => void copyValue(inv.id, fullInviteUrl)}
                        className="inline-flex shrink-0 items-center gap-1 rounded border border-border-subtle px-2 py-0.5 text-[10px] text-content-secondary hover:bg-panel hover:text-content-primary"
                      >
                        {copiedId === inv.id ? (
                          <Check className="h-3 w-3 text-status-success" />
                        ) : (
                          <Copy className="h-3 w-3" />
                        )}
                        {copiedId === inv.id ? 'Copied' : 'Copy'}
                      </button>
                    </div>
                  );
                })}
              </div>
            )}
          </form>
        </div>
      )}
    </div>
  );
}
