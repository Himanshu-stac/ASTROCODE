import { useEffect, useRef, useState, type FormEvent } from 'react';
import { MessageSquare, Send, Wifi, WifiOff } from 'lucide-react';
import type { ChatMessage, RoomStatus, RoomWsStatus, TypingUser } from '../../types/api';
import { Badge } from '../ui/Badge';
import { Button } from '../ui/Button';

interface RoomChatPanelProps {
  roomId: string;
  roomStatus: RoomStatus;
  wsStatus: RoomWsStatus;
  messages: ChatMessage[];
  typingUsers: TypingUser[];
  currentUserId: string;
  onSendMessage: (content: string) => Promise<void>;
  onTypingChange: (typing: boolean) => void;
}

function formatMessageTime(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  return date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
}

export function RoomChatPanel({
  roomId,
  roomStatus,
  wsStatus,
  messages,
  typingUsers,
  currentUserId,
  onSendMessage,
  onTypingChange,
}: RoomChatPanelProps) {
  const [draft, setDraft] = useState('');
  const [sending, setSending] = useState(false);
  const [sendError, setSendError] = useState<string | null>(null);
  const listEndRef = useRef<HTMLDivElement | null>(null);
  const typingTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const isTypingRef = useRef(false);

  useEffect(() => {
    listEndRef.current?.scrollIntoView?.({ behavior: 'smooth' });
  }, [messages.length, typingUsers.length]);

  useEffect(() => {
    return () => {
      if (typingTimeoutRef.current) {
        clearTimeout(typingTimeoutRef.current);
      }
      if (isTypingRef.current) {
        onTypingChange(false);
        isTypingRef.current = false;
      }
    };
  }, [roomId, onTypingChange]);

  const handleDraftChange = (next: string) => {
    setDraft(next);
    if (roomStatus !== 'ACTIVE') return;

    if (next.trim().length > 0) {
      if (!isTypingRef.current) {
        isTypingRef.current = true;
        onTypingChange(true);
      }
      if (typingTimeoutRef.current) {
        clearTimeout(typingTimeoutRef.current);
      }
      typingTimeoutRef.current = setTimeout(() => {
        if (isTypingRef.current) {
          isTypingRef.current = false;
          onTypingChange(false);
        }
      }, 2000);
    } else if (isTypingRef.current) {
      isTypingRef.current = false;
      onTypingChange(false);
    }
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    const content = draft.trim();
    if (!content || sending || roomStatus === 'CLOSED') return;

    if (typingTimeoutRef.current) {
      clearTimeout(typingTimeoutRef.current);
      typingTimeoutRef.current = null;
    }
    if (isTypingRef.current) {
      isTypingRef.current = false;
      onTypingChange(false);
    }

    setSending(true);
    setSendError(null);
    try {
      await onSendMessage(content);
      setDraft('');
    } catch (err) {
      setSendError(err instanceof Error ? err.message : 'Failed to send message');
    } finally {
      setSending(false);
    }
  };

  const typingText =
    typingUsers.length === 0
      ? null
      : typingUsers.length === 1
        ? `${typingUsers[0].fullName} is typing...`
        : `${typingUsers.map((u) => u.fullName).join(', ')} are typing...`;

  return (
    <div className="flex h-full flex-col">
      <div className="flex items-center justify-between border-b border-border-subtle px-3 py-2">
        <div className="flex items-center gap-1.5 text-xs font-medium text-content-primary">
          <MessageSquare className="h-3.5 w-3.5 text-accent-primary" />
          <span>Room Chat</span>
          <span className="font-mono text-[10px] text-content-muted">({messages.length})</span>
        </div>
        <Badge
          variant={
            wsStatus === 'connected' ? 'success' : wsStatus === 'connecting' ? 'warning' : 'error'
          }
          className="text-[10px]"
        >
          {wsStatus === 'connected' ? (
            <Wifi className="h-2.5 w-2.5" />
          ) : (
            <WifiOff className="h-2.5 w-2.5" />
          )}
          {wsStatus === 'connected' ? 'Live' : wsStatus === 'connecting' ? 'Syncing' : 'Offline'}
        </Badge>
      </div>

      <div className="flex-1 space-y-2.5 overflow-y-auto p-3" aria-label="Chat messages">
        {messages.length === 0 && (
          <div className="rounded-md border border-dashed border-border-subtle bg-canvas p-4 text-center text-xs text-content-muted">
            No messages yet. Start coordinating with your room teammates below.
          </div>
        )}

        {messages.map((msg) => {
          if (msg.messageType === 'SYSTEM') {
            return (
              <div
                key={msg.id}
                className="flex items-center justify-between gap-2 rounded bg-canvas/80 px-2.5 py-1 text-[11px] text-content-muted"
              >
                <span className="truncate">{msg.content}</span>
                <span className="shrink-0 font-mono text-[10px]">
                  {formatMessageTime(msg.createdAt)}
                </span>
              </div>
            );
          }

          const isSelf = msg.senderId === currentUserId;
          return (
            <div
              key={msg.id}
              className={`rounded-md border p-2.5 text-xs ${
                isSelf
                  ? 'border-accent-primary/40 bg-accent-primary/10'
                  : 'border-border-subtle bg-canvas'
              }`}
            >
              <div className="mb-1 flex items-center justify-between gap-2">
                <div className="flex min-w-0 items-center gap-1.5">
                  <span className="truncate font-semibold text-content-primary">
                    {msg.senderName}
                  </span>
                  <span className="truncate font-mono text-[10px] text-content-muted">
                    @{msg.senderUsername}
                  </span>
                </div>
                <span className="shrink-0 font-mono text-[10px] text-content-muted">
                  {formatMessageTime(msg.createdAt)}
                </span>
              </div>
              <p className="whitespace-pre-wrap break-words leading-relaxed text-content-primary">
                {msg.content}
              </p>
            </div>
          );
        })}
        <div ref={listEndRef} />
      </div>

      <div className="border-t border-border-subtle bg-canvas/60 p-2.5">
        {typingText && (
          <p className="mb-1.5 px-1 text-[11px] italic text-accent-secondary" aria-live="polite">
            {typingText}
          </p>
        )}
        {sendError && <p className="mb-1.5 px-1 text-[11px] text-status-error">{sendError}</p>}
        <form onSubmit={handleSubmit} className="flex items-center gap-1.5">
          <input
            type="text"
            aria-label="Room chat message"
            placeholder={
              roomStatus === 'CLOSED' ? 'Room is closed' : 'Send a message to room...'
            }
            disabled={roomStatus === 'CLOSED' || sending}
            value={draft}
            onChange={(e) => handleDraftChange(e.target.value)}
            maxLength={2000}
            className="h-8 flex-1 rounded-md border border-border-subtle bg-surface px-2.5 text-xs text-content-primary placeholder:text-content-muted focus:border-accent-primary focus:outline-none disabled:opacity-50"
          />
          <Button
            type="submit"
            size="sm"
            loading={sending}
            disabled={roomStatus === 'CLOSED' || !draft.trim()}
            aria-label="Send message"
            className="h-8 px-2.5"
          >
            <Send className="h-3.5 w-3.5" />
          </Button>
        </form>
      </div>
    </div>
  );
}
