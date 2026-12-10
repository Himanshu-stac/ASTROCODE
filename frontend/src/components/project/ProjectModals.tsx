import { useEffect, useState, type FormEvent } from 'react';
import {
  AlertCircle,
  Clock,
  DoorOpen,
  Globe,
  Lock,
  Radio,
  RefreshCw,
  Shield,
  Trash2,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import {
  cancelCollaborationInvitation,
  createProjectInvitation,
  extractApiError,
  fetchProjectInvitations,
  resendCollaborationInvitation,
} from '../../lib/api';
import type {
  CollaborationInvitation,
  ProjectMember,
  ProjectSummary,
  RoomDetail,
  RoomSummary,
  RoomVisibility,
} from '../../types/api';
import { Badge } from '../ui/Badge';
import { Button } from '../ui/Button';
import { Input } from '../ui/Input';
import { Modal } from '../ui/Modal';

const LANGUAGE_OPTIONS = [
  { value: 'java', label: 'Java' },
  { value: 'python', label: 'Python' },
  { value: 'c', label: 'C' },
  { value: 'cpp', label: 'C++' },
  { value: 'javascript', label: 'JavaScript' },
  { value: 'typescript', label: 'TypeScript' },
];

interface CreateProjectModalProps {
  open: boolean;
  onClose: () => void;
  onCreate: (payload: {
    name: string;
    description?: string;
    defaultLanguage: string;
  }) => Promise<ProjectSummary | null>;
}

export function CreateProjectModal({ open, onClose, onCreate }: CreateProjectModalProps) {
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [defaultLanguage, setDefaultLanguage] = useState('java');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (open) {
      setName('');
      setDescription('');
      setDefaultLanguage('java');
      setError(null);
    }
  }, [open]);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (name.trim().length < 2) {
      setError('Project name must be at least 2 characters');
      return;
    }
    setLoading(true);
    setError(null);
    try {
      await onCreate({
        name: name.trim(),
        description: description.trim() || undefined,
        defaultLanguage,
      });
      onClose();
    } catch (err) {
      setError(extractApiError(err).message);
    } finally {
      setLoading(false);
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Create New Project"
      description="Initialize a workspace with a starter source folder and README."
    >
      <form onSubmit={handleSubmit} className="space-y-4">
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
          label="Project Name"
          placeholder="distributed-cache"
          value={name}
          onChange={(e) => setName(e.target.value)}
          autoFocus
        />

        <div className="flex flex-col gap-1.5">
          <label htmlFor="create-proj-desc" className="text-xs font-medium text-content-secondary">
            Description
          </label>
          <textarea
            id="create-proj-desc"
            rows={2}
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder="Optional summary of your project..."
            className="w-full rounded-md border border-border-subtle bg-canvas p-2.5 text-sm text-content-primary placeholder:text-content-muted focus:border-accent-primary focus:outline-none focus:ring-2 focus:ring-accent-primary/50"
          />
        </div>

        <div className="flex flex-col gap-1.5">
          <label htmlFor="create-proj-lang" className="text-xs font-medium text-content-secondary">
            Default Language
          </label>
          <select
            id="create-proj-lang"
            value={defaultLanguage}
            onChange={(e) => setDefaultLanguage(e.target.value)}
            className="h-9 rounded-md border border-border-subtle bg-canvas px-3 text-sm text-content-primary focus:border-accent-primary focus:outline-none focus:ring-2 focus:ring-accent-primary/50"
          >
            {LANGUAGE_OPTIONS.map((opt) => (
              <option key={opt.value} value={opt.value}>
                {opt.label}
              </option>
            ))}
          </select>
        </div>

        <div className="flex justify-end gap-2 pt-2">
          <Button type="button" variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" loading={loading}>
            Create Project
          </Button>
        </div>
      </form>
    </Modal>
  );
}

interface RenameProjectModalProps {
  project: ProjectSummary | null;
  onClose: () => void;
  onRename: (
    projectId: string,
    payload: { name: string; description?: string; defaultLanguage?: string },
  ) => Promise<ProjectSummary | null>;
}

export function RenameProjectModal({ project, onClose, onRename }: RenameProjectModalProps) {
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [defaultLanguage, setDefaultLanguage] = useState('java');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (project) {
      setName(project.name);
      setDescription(project.description ?? '');
      setDefaultLanguage(project.defaultLanguage);
      setError(null);
    }
  }, [project]);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!project) return;
    if (name.trim().length < 2) {
      setError('Project name must be at least 2 characters');
      return;
    }
    setLoading(true);
    setError(null);
    try {
      await onRename(project.id, {
        name: name.trim(),
        description: description.trim(),
        defaultLanguage,
      });
      onClose();
    } catch (err) {
      setError(extractApiError(err).message);
    } finally {
      setLoading(false);
    }
  };

  return (
    <Modal
      open={Boolean(project)}
      onClose={onClose}
      title="Rename & Configure Project"
      description="Update the project title, description, or primary language."
    >
      <form onSubmit={handleSubmit} className="space-y-4">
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
          label="Project Name"
          value={name}
          onChange={(e) => setName(e.target.value)}
          autoFocus
        />

        <div className="flex flex-col gap-1.5">
          <label htmlFor="rename-proj-desc" className="text-xs font-medium text-content-secondary">
            Description
          </label>
          <textarea
            id="rename-proj-desc"
            rows={2}
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            className="w-full rounded-md border border-border-subtle bg-canvas p-2.5 text-sm text-content-primary focus:border-accent-primary focus:outline-none focus:ring-2 focus:ring-accent-primary/50"
          />
        </div>

        <div className="flex flex-col gap-1.5">
          <label htmlFor="rename-proj-lang" className="text-xs font-medium text-content-secondary">
            Default Language
          </label>
          <select
            id="rename-proj-lang"
            value={defaultLanguage}
            onChange={(e) => setDefaultLanguage(e.target.value)}
            className="h-9 rounded-md border border-border-subtle bg-canvas px-3 text-sm text-content-primary focus:border-accent-primary focus:outline-none focus:ring-2 focus:ring-accent-primary/50"
          >
            {LANGUAGE_OPTIONS.map((opt) => (
              <option key={opt.value} value={opt.value}>
                {opt.label}
              </option>
            ))}
          </select>
        </div>

        <div className="flex justify-end gap-2 pt-2">
          <Button type="button" variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" loading={loading}>
            Save Changes
          </Button>
        </div>
      </form>
    </Modal>
  );
}

interface DeleteProjectModalProps {
  project: ProjectSummary | null;
  onClose: () => void;
  onConfirmDelete: (projectId: string) => Promise<void>;
}

export function DeleteProjectModal({
  project,
  onClose,
  onConfirmDelete,
}: DeleteProjectModalProps) {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setError(null);
  }, [project]);

  const handleDelete = async () => {
    if (!project) return;
    setLoading(true);
    setError(null);
    try {
      await onConfirmDelete(project.id);
      onClose();
    } catch (err) {
      setError(extractApiError(err).message);
    } finally {
      setLoading(false);
    }
  };

  return (
    <Modal
      open={Boolean(project)}
      onClose={onClose}
      title="Delete Project"
      description="This permanently deletes the project, collaborators, and all nested files."
    >
      <div className="space-y-4">
        {error && (
          <div
            role="alert"
            className="flex items-start gap-2 rounded-md border border-status-error/40 bg-status-error/10 p-3 text-xs text-status-error"
          >
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
            <span>{error}</span>
          </div>
        )}

        <p className="text-xs leading-relaxed text-content-secondary">
          Are you sure you want to delete{' '}
          <span className="font-mono font-semibold text-content-primary">{project?.name}</span>? This
          action cannot be undone.
        </p>

        <div className="flex justify-end gap-2">
          <Button type="button" variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button
            type="button"
            variant="danger"
            loading={loading}
            leftIcon={<Trash2 className="h-3.5 w-3.5" />}
            onClick={() => void handleDelete()}
          >
            Delete Project
          </Button>
        </div>
      </div>
    </Modal>
  );
}

interface CollaboratorsModalProps {
  open: boolean;
  onClose: () => void;
  project: ProjectSummary;
  members: ProjectMember[];
  onRemoveCollaborator: (memberId: string) => Promise<boolean>;
  onUpdateCollaboratorRole?: (memberId: string, role: 'EDITOR' | 'VIEWER') => Promise<ProjectMember | null>;
}

export function CollaboratorsModal({
  open,
  onClose,
  project,
  members,
  onRemoveCollaborator,
  onUpdateCollaboratorRole,
}: CollaboratorsModalProps) {
  const isOwner = project.currentUserRole === 'OWNER';
  const [recipient, setRecipient] = useState('');
  const [role, setRole] = useState<'EDITOR' | 'VIEWER'>('EDITOR');
  const [message, setMessage] = useState('');
  const [loading, setLoading] = useState(false);
  const [loadingInvites, setLoadingInvites] = useState(false);
  const [pendingInvitations, setPendingInvitations] = useState<CollaborationInvitation[]>([]);
  const [busyInviteId, setBusyInviteId] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setRecipient('');
    setRole('EDITOR');
    setMessage('');
    setSuccessMsg(null);
    setError(null);
    if (!isOwner) return;

    let active = true;
    setLoadingInvites(true);
    fetchProjectInvitations(project.id, { status: 'PENDING', page: 0, size: 25 })
      .then((res) => {
        if (active) setPendingInvitations(res.items);
      })
      .catch(() => {
        // Ignore transient invitation list error while opening modal
      })
      .finally(() => {
        if (active) setLoadingInvites(false);
      });

    return () => {
      active = false;
    };
  }, [open, isOwner, project.id]);

  const handleInvite = async (e: FormEvent) => {
    e.preventDefault();
    const trimmed = recipient.trim();
    if (!trimmed) {
      setError('Enter a recipient email address or username');
      return;
    }
    setLoading(true);
    setError(null);
    setSuccessMsg(null);
    try {
      const created = await createProjectInvitation(project.id, {
        recipient: trimmed,
        requestedRole: role,
        message: message.trim() || undefined,
      });
      setPendingInvitations((prev) => [created, ...prev.filter((inv) => inv.id !== created.id)]);
      setRecipient('');
      setMessage('');
      setSuccessMsg(`Invitation sent to ${created.recipientEmail}. Project access requires acceptance.`);
    } catch (err) {
      setError(extractApiError(err).message);
    } finally {
      setLoading(false);
    }
  };

  const handleResend = async (invitationId: string) => {
    setBusyInviteId(invitationId);
    setError(null);
    setSuccessMsg(null);
    try {
      const updated = await resendCollaborationInvitation(invitationId);
      setPendingInvitations((prev) => prev.map((i) => (i.id === invitationId ? updated : i)));
      setSuccessMsg(`Invitation resent to ${updated.recipientEmail}.`);
    } catch (err) {
      setError(extractApiError(err).message);
    } finally {
      setBusyInviteId(null);
    }
  };

  const handleCancel = async (invitationId: string) => {
    setBusyInviteId(invitationId);
    setError(null);
    setSuccessMsg(null);
    try {
      await cancelCollaborationInvitation(invitationId);
      setPendingInvitations((prev) => prev.filter((i) => i.id !== invitationId));
      setSuccessMsg('Pending invitation cancelled.');
    } catch (err) {
      setError(extractApiError(err).message);
    } finally {
      setBusyInviteId(null);
    }
  };

  const handleRemove = async (memberId: string) => {
    setError(null);
    try {
      await onRemoveCollaborator(memberId);
    } catch (err) {
      setError(extractApiError(err).message);
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Project Collaborators"
      description={
        isOwner
          ? `Invite collaborators and manage active access for ${project.name}`
          : `Active collaborators on ${project.name}`
      }
    >
      <div className="space-y-5">
        {successMsg && (
          <div
            role="status"
            className="rounded-md border border-status-success/40 bg-status-success/10 p-3 text-xs text-status-success"
          >
            {successMsg}
          </div>
        )}

        {error && (
          <div
            role="alert"
            className="flex items-start gap-2 rounded-md border border-status-error/40 bg-status-error/10 p-3 text-xs text-status-error"
          >
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
            <span>{error}</span>
          </div>
        )}

        {isOwner && (
          <form onSubmit={handleInvite} className="space-y-3 rounded-md border border-border-subtle bg-canvas p-3">
            <p className="flex items-center gap-1.5 text-xs font-medium text-content-primary">
              <UserPlus className="h-3.5 w-3.5 text-accent-primary" />
              Invite Collaborator
            </p>
            <div className="grid gap-2 sm:grid-cols-12">
              <div className="sm:col-span-8">
                <Input
                  placeholder="Email address or username"
                  aria-label="Collaborator email or username"
                  value={recipient}
                  onChange={(e) => setRecipient(e.target.value)}
                />
              </div>
              <div className="sm:col-span-4">
                <select
                  aria-label="Collaborator role"
                  value={role}
                  onChange={(e) => setRole(e.target.value as 'EDITOR' | 'VIEWER')}
                  className="h-9 w-full rounded-md border border-border-subtle bg-surface px-2.5 text-xs text-content-primary focus:border-accent-primary focus:outline-none"
                >
                  <option value="EDITOR">EDITOR</option>
                  <option value="VIEWER">VIEWER</option>
                </select>
              </div>
            </div>
            <Input
              placeholder="Optional invitation message..."
              aria-label="Optional invitation message"
              value={message}
              onChange={(e) => setMessage(e.target.value)}
            />
            <div className="flex justify-end">
              <Button type="submit" size="sm" loading={loading} leftIcon={<UserPlus className="h-3.5 w-3.5" />}>
                Send Invitation
              </Button>
            </div>
          </form>
        )}

        <div className="space-y-2">
          <p className="flex items-center gap-1.5 text-xs font-medium text-content-secondary">
            <Users className="h-3.5 w-3.5" />
            Active Collaborators ({members.length})
          </p>
          <div className="max-h-56 space-y-2 overflow-y-auto pr-1">
            {members.map((member) => (
              <div
                key={member.id}
                className="flex items-center justify-between rounded-md border border-border-subtle bg-canvas px-3 py-2"
              >
                <div className="min-w-0">
                  <p className="truncate text-xs font-medium text-content-primary">
                    {member.fullName}
                  </p>
                  <p className="truncate font-mono text-[11px] text-content-muted">
                    @{member.username} · {member.email}
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  {isOwner && member.role !== 'OWNER' && onUpdateCollaboratorRole ? (
                    <select
                      aria-label={`Role for ${member.username}`}
                      value={member.role}
                      onChange={(e) =>
                        void onUpdateCollaboratorRole(member.id, e.target.value as 'EDITOR' | 'VIEWER')
                      }
                      className="h-7 rounded border border-border-subtle bg-surface px-2 text-[11px] text-content-primary"
                    >
                      <option value="EDITOR">EDITOR</option>
                      <option value="VIEWER">VIEWER</option>
                    </select>
                  ) : (
                    <Badge
                      variant={
                        member.role === 'OWNER'
                          ? 'accent'
                          : member.role === 'EDITOR'
                            ? 'cyan'
                            : 'default'
                      }
                    >
                      <Shield className="h-3 w-3" />
                      {member.role}
                    </Badge>
                  )}
                  {isOwner && member.role !== 'OWNER' && (
                    <button
                      type="button"
                      onClick={() => void handleRemove(member.id)}
                      title={`Remove ${member.username}`}
                      aria-label={`Remove ${member.username}`}
                      className="rounded p-1 text-content-muted hover:bg-status-error/15 hover:text-status-error"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
        </div>

        {isOwner && (
          <div className="space-y-2">
            <p className="text-xs font-medium text-content-secondary">
              Pending Invitations ({pendingInvitations.length})
            </p>
            {loadingInvites ? (
              <div className="h-12 animate-pulse rounded-md bg-canvas" />
            ) : pendingInvitations.length === 0 ? (
              <p className="rounded-md border border-dashed border-border-subtle px-3 py-3 text-xs text-content-muted">
                No pending invitations.
              </p>
            ) : (
              <div className="max-h-44 space-y-2 overflow-y-auto pr-1">
                {pendingInvitations.map((inv) => (
                  <div
                    key={inv.id}
                    className="flex items-center justify-between rounded-md border border-border-subtle bg-canvas px-3 py-2"
                  >
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="truncate text-xs font-medium text-content-primary">
                          {inv.recipientUsername ? `@${inv.recipientUsername}` : inv.recipientEmail}
                        </span>
                        <Badge variant="default">{inv.requestedRole}</Badge>
                        <Badge variant="accent">PENDING</Badge>
                      </div>
                      <p className="mt-0.5 inline-flex items-center gap-1 text-[10px] text-content-muted">
                        <Clock className="h-2.5 w-2.5" />
                        Expires {new Date(inv.expiresAt).toLocaleDateString()}
                      </p>
                    </div>
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        disabled={busyInviteId === inv.id}
                        onClick={() => void handleResend(inv.id)}
                        title="Resend invitation"
                        aria-label={`Resend invitation to ${inv.recipientEmail}`}
                        className="rounded p-1 text-content-secondary hover:bg-panel hover:text-content-primary disabled:opacity-50"
                      >
                        <RefreshCw className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        disabled={busyInviteId === inv.id}
                        onClick={() => void handleCancel(inv.id)}
                        title="Cancel invitation"
                        aria-label={`Cancel invitation to ${inv.recipientEmail}`}
                        className="rounded p-1 text-content-secondary hover:bg-status-error/15 hover:text-status-error disabled:opacity-50"
                      >
                        <X className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </div>
    </Modal>
  );
}

interface JoinRoomModalProps {
  open: boolean;
  onClose: () => void;
  onJoinRoom: (payload: { roomIdentifier?: string; inviteToken?: string }) => Promise<RoomDetail>;
}

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const ROOM_CODE_REGEX = /^DS-[A-Z0-9]{4}-[A-Z0-9]{4}$/i;

function parseRoomJoinInput(raw: string): { roomIdentifier?: string; inviteToken?: string } {
  const trimmed = raw.trim();
  const inviteMatch = trimmed.match(/\/rooms\/join\/([^/?#\s]+)/i);
  if (inviteMatch?.[1]) {
    return { inviteToken: inviteMatch[1] };
  }
  if (UUID_REGEX.test(trimmed) || ROOM_CODE_REGEX.test(trimmed)) {
    return { roomIdentifier: trimmed };
  }
  if (/^[a-f0-9]{24,}$/i.test(trimmed)) {
    return { inviteToken: trimmed };
  }
  return { roomIdentifier: trimmed };
}

export function JoinRoomModal({ open, onClose, onJoinRoom }: JoinRoomModalProps) {
  const [targetId, setTargetId] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (open) {
      setTargetId('');
      setError(null);
      setLoading(false);
    }
  }, [open]);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    const trimmed = targetId.trim();
    if (!trimmed) {
      setError('Enter a room code (e.g. DS-AB12-CD34), room ID, or invitation link');
      return;
    }

    setLoading(true);
    setError(null);
    try {
      await onJoinRoom(parseRoomJoinInput(trimmed));
      onClose();
    } catch (err) {
      setError(extractApiError(err).message);
    } finally {
      setLoading(false);
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Join Coding Room"
      description="Enter a room code (DS-XXXX-XXXX), room UUID, or invitation link shared with your account."
    >
      <form onSubmit={handleSubmit} className="space-y-4">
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
          label="Room Code, Room ID, or Invitation Link"
          placeholder="e.g. DS-A1B2-C3D4 or http://.../rooms/join/..."
          value={targetId}
          onChange={(e) => setTargetId(e.target.value)}
          leftIcon={<DoorOpen className="h-4 w-4" />}
          autoFocus
        />

        <div className="flex justify-end gap-2">
          <Button type="button" variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" loading={loading}>
            Join Room
          </Button>
        </div>
      </form>
    </Modal>
  );
}

interface CreateRoomModalProps {
  project: ProjectSummary | null;
  onClose: () => void;
  onCreateRoom: (payload: {
    projectId: string;
    name: string;
    description?: string;
    visibility: RoomVisibility;
  }) => Promise<RoomSummary>;
}

export function CreateRoomModal({ project, onClose, onCreateRoom }: CreateRoomModalProps) {
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [visibility, setVisibility] = useState<RoomVisibility>('PRIVATE');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (project) {
      setName(`${project.name} Live Session`);
      setDescription(project.description || '');
      setVisibility('PRIVATE');
      setError(null);
      setLoading(false);
    }
  }, [project]);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!project) return;
    if (name.trim().length < 2) {
      setError('Room name must be at least 2 characters');
      return;
    }

    setLoading(true);
    setError(null);
    try {
      await onCreateRoom({
        projectId: project.id,
        name: name.trim(),
        description: description.trim() || undefined,
        visibility,
      });
      onClose();
    } catch (err) {
      setError(extractApiError(err).message);
    } finally {
      setLoading(false);
    }
  };

  return (
    <Modal
      open={Boolean(project)}
      onClose={onClose}
      title="Start Coding Room"
      description={
        project
          ? `Create a live collaborative coding room backed by ${project.name}`
          : undefined
      }
    >
      <form onSubmit={handleSubmit} className="space-y-4">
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
          label="Room Name"
          placeholder="e.g. Sprint Pair Debugging"
          value={name}
          onChange={(e) => setName(e.target.value)}
          leftIcon={<Radio className="h-4 w-4" />}
          autoFocus
        />

        <div>
          <label
            htmlFor="create-room-description"
            className="mb-1.5 block text-xs font-medium text-content-secondary"
          >
            Session Notes (optional)
          </label>
          <textarea
            id="create-room-description"
            rows={2}
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder="Agenda or goals for this room..."
            className="w-full rounded-md border border-border-subtle bg-canvas px-3 py-2 text-xs text-content-primary placeholder:text-content-muted focus:border-accent-primary focus:outline-none"
          />
        </div>

        <div>
          <p className="mb-1.5 text-xs font-medium text-content-secondary">Room Visibility</p>
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => setVisibility('PRIVATE')}
              className={`flex items-center gap-2 rounded-md border p-2.5 text-left text-xs transition-colors ${
                visibility === 'PRIVATE'
                  ? 'border-accent-primary bg-accent-primary/15 text-content-primary'
                  : 'border-border-subtle bg-canvas text-content-secondary hover:border-border-strong'
              }`}
            >
              <Lock className="h-4 w-4 shrink-0 text-accent-primary" />
              <div>
                <p className="font-medium">Private</p>
                <p className="text-[10px] text-content-muted">Invite link or member only</p>
              </div>
            </button>
            <button
              type="button"
              onClick={() => setVisibility('PUBLIC')}
              className={`flex items-center gap-2 rounded-md border p-2.5 text-left text-xs transition-colors ${
                visibility === 'PUBLIC'
                  ? 'border-accent-secondary bg-accent-secondary/15 text-content-primary'
                  : 'border-border-subtle bg-canvas text-content-secondary hover:border-border-strong'
              }`}
            >
              <Globe className="h-4 w-4 shrink-0 text-accent-secondary" />
              <div>
                <p className="font-medium">Public</p>
                <p className="text-[10px] text-content-muted">Anyone with room code</p>
              </div>
            </button>
          </div>
        </div>

        <div className="flex justify-end gap-2">
          <Button type="button" variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" loading={loading}>
            Launch Room
          </Button>
        </div>
      </form>
    </Modal>
  );
}
