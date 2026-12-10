function resolveWsEndpoint(channel: 'yjs' | 'rooms' | 'interviews' | 'notifications'): string {
  const configured = import.meta.env.VITE_WS_BASE_URL;
  if (configured) {
    const normalizedOrigin = configured
      .trim()
      .replace(/^http:\/\//i, 'ws://')
      .replace(/^https:\/\//i, 'wss://')
      .replace(/\/ws\/(yjs|rooms|interviews|notifications)\/?$/i, '')
      .replace(/\/ws\/?$/i, '')
      .replace(/\/+$/, '');
    return `${normalizedOrigin}/ws/${channel}`;
  }
  const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
  return `${protocol}//${window.location.host}/ws/${channel}`;
}

export function getYjsWebSocketBaseUrl(): string {
  return resolveWsEndpoint('yjs');
}

export function getRoomWebSocketUrl(roomId: string, token: string): string {
  return `${resolveWsEndpoint('rooms')}/${encodeURIComponent(roomId)}?token=${encodeURIComponent(token)}`;
}

export function getInterviewWebSocketUrl(sessionId: string, token: string): string {
  return `${resolveWsEndpoint('interviews')}/${encodeURIComponent(sessionId)}?token=${encodeURIComponent(token)}`;
}

export function getNotificationWebSocketUrl(token: string): string {
  return `${resolveWsEndpoint('notifications')}?token=${encodeURIComponent(token)}`;
}
