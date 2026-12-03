import * as Y from 'yjs';
import type { ActiveCollaborator } from '../types/api';

const COLLABORATOR_PALETTE = [
  '#6366F1', // indigo
  '#06B6D4', // cyan
  '#10B981', // emerald
  '#F59E0B', // amber
  '#EC4899', // pink
  '#8B5CF6', // violet
  '#14B8A6', // teal
  '#F97316', // orange
];

export function colorForUser(userKey: string): string {
  let hash = 0;
  for (let i = 0; i < userKey.length; i += 1) {
    hash = (hash * 31 + userKey.charCodeAt(i)) >>> 0;
  }
  return COLLABORATOR_PALETTE[hash % COLLABORATOR_PALETTE.length];
}

export function getYjsWebSocketBaseUrl(): string {
  const configured = import.meta.env.VITE_WS_BASE_URL;
  if (configured) return configured.replace(/\/+$/, '');
  const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
  return `${protocol}//${window.location.host}/ws/yjs`;
}

export function getRoomWebSocketUrl(roomId: string, token: string): string {
  const configured = import.meta.env.VITE_WS_BASE_URL;
  let wsOriginAndPrefix: string;
  if (configured) {
    wsOriginAndPrefix = configured.replace(/\/ws\/yjs\/?$/, '/ws/rooms').replace(/\/+$/, '');
    if (!wsOriginAndPrefix.endsWith('/ws/rooms')) {
      wsOriginAndPrefix = `${wsOriginAndPrefix}/ws/rooms`;
    }
  } else {
    const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    wsOriginAndPrefix = `${protocol}//${window.location.host}/ws/rooms`;
  }
  return `${wsOriginAndPrefix}/${encodeURIComponent(roomId)}?token=${encodeURIComponent(token)}`;
}

export function getInterviewWebSocketUrl(sessionId: string, token: string): string {
  const configured = import.meta.env.VITE_WS_BASE_URL;
  let wsOriginAndPrefix: string;
  if (configured) {
    wsOriginAndPrefix = configured.replace(/\/ws\/yjs\/?$/, '/ws/interviews').replace(/\/+$/, '');
    if (!wsOriginAndPrefix.endsWith('/ws/interviews')) {
      wsOriginAndPrefix = `${wsOriginAndPrefix}/ws/interviews`;
    }
  } else {
    const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    wsOriginAndPrefix = `${protocol}//${window.location.host}/ws/interviews`;
  }
  return `${wsOriginAndPrefix}/${encodeURIComponent(sessionId)}?token=${encodeURIComponent(token)}`;
}

export function encodeYjsStateBase64(doc: Y.Doc): string {
  const bytes = Y.encodeStateAsUpdate(doc);
  let binary = '';
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
  }
  return window.btoa(binary);
}

interface AwarenessUserField {
  id?: string;
  username?: string;
  name?: string;
  color?: string;
  role?: string;
}

export function extractActiveCollaborators(
  states: Map<number, Record<string, unknown>>,
  localClientId: number,
): ActiveCollaborator[] {
  const list: ActiveCollaborator[] = [];
  states.forEach((state, clientId) => {
    const user = state?.user as AwarenessUserField | undefined;
    if (!user || (!user.name && !user.username)) return;
    list.push({
      clientId,
      userId: user.id ?? String(clientId),
      username: user.username ?? 'collaborator',
      name: user.name ?? user.username ?? 'Collaborator',
      color: user.color ?? '#6366F1',
      role: user.role ?? 'EDITOR',
      isSelf: clientId === localClientId,
    });
  });
  return list.sort((a, b) => {
    if (a.isSelf !== b.isSelf) return a.isSelf ? -1 : 1;
    return a.name.localeCompare(b.name);
  });
}

function escapeCssContent(raw: string): string {
  return raw.replace(/\\/g, '\\\\').replace(/"/g, '\\"').replace(/\n/g, ' ');
}

export function buildAwarenessCursorCss(
  states: Map<number, Record<string, unknown>>,
  localClientId: number,
): string {
  const rules: string[] = [];
  states.forEach((state, clientId) => {
    if (clientId === localClientId) return;
    const user = state?.user as AwarenessUserField | undefined;
    if (!user) return;
    const color = user.color || '#06B6D4';
    const label = escapeCssContent(user.name || user.username || 'Collaborator');
    rules.push(`
      .yRemoteSelection-${clientId} {
        background-color: ${color}33;
      }
      .yRemoteSelectionHead-${clientId} {
        position: relative;
        border-left: 2px solid ${color};
        box-sizing: border-box;
      }
      .yRemoteSelectionHead-${clientId}::after {
        content: "${label}";
        position: absolute;
        top: -1.4em;
        left: -2px;
        background-color: ${color};
        color: #0B0F19;
        font-family: Inter, system-ui, sans-serif;
        font-size: 10px;
        font-weight: 600;
        line-height: 1.2;
        padding: 1px 5px;
        border-radius: 3px 3px 3px 0;
        white-space: nowrap;
        pointer-events: none;
        z-index: 25;
      }
    `);
  });
  return rules.join('\n');
}
