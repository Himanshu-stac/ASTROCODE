import { render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import * as Y from 'yjs';
import { IdeRightSidebar } from '../components/ide/IdeRightSidebar';
import {
  buildAwarenessCursorCss,
  colorForUser,
  encodeYjsStateBase64,
  extractActiveCollaborators,
  getInterviewWebSocketUrl,
  getRoomWebSocketUrl,
  getYjsWebSocketBaseUrl,
} from '../lib/collaboration';
import type { ActiveCollaborator, ProjectMember } from '../types/api';

describe('ASTROCODE Yjs CRDT & Awareness', () => {
  it('converges conflict-free across concurrent, disconnected, and reconnected Yjs edits', () => {
    const docA = new Y.Doc();
    const docB = new Y.Doc();
    const textA = docA.getText('monaco');
    const textB = docB.getText('monaco');

    // Initial seed from A -> B
    textA.insert(0, 'public class Main {\n    public static void main(String[] args) {}\n}');
    Y.applyUpdate(docB, Y.encodeStateAsUpdate(docA));
    expect(textB.toString()).toBe(textA.toString());

    // Simulate network partition: both A and B edit concurrently at overlapping/same region
    textA.insert(0, '// Author A header\n');
    textB.insert(0, '// Author B header\n');
    textB.insert(textB.length, '\n// Footer B');

    // Reconnect: exchange state-vector diffs in both directions
    const diffForB = Y.encodeStateAsUpdate(docA, Y.encodeStateVector(docB));
    const diffForA = Y.encodeStateAsUpdate(docB, Y.encodeStateVector(docA));
    Y.applyUpdate(docB, diffForB);
    Y.applyUpdate(docA, diffForA);

    expect(textA.toString()).toBe(textB.toString());
    expect(textA.toString()).toContain('// Author A header');
    expect(textA.toString()).toContain('// Author B header');
    expect(textA.toString()).toContain('// Footer B');

    // Verify Base64 snapshot roundtrip matches merged document
    const base64 = encodeYjsStateBase64(docA);
    const restoredDoc = new Y.Doc();
    const binary = Uint8Array.from(window.atob(base64), (c) => c.charCodeAt(0));
    Y.applyUpdate(restoredDoc, binary);
    expect(restoredDoc.getText('monaco').toString()).toBe(textA.toString());

    docA.destroy();
    docB.destroy();
    restoredDoc.destroy();
  });

  it('builds awareness cursor CSS and extracts active collaborators with distinct colors', () => {
    const states = new Map<number, Record<string, unknown>>([
      [
        101,
        {
          user: {
            id: 'user-a',
            username: 'alice_dev',
            name: 'Alice Mercer',
            color: colorForUser('user-a'),
            role: 'OWNER',
          },
        },
      ],
      [
        202,
        {
          user: {
            id: 'user-b',
            username: 'bob_dev',
            name: 'Bob Builder',
            color: colorForUser('user-b'),
            role: 'EDITOR',
          },
        },
      ],
    ]);

    const collabs = extractActiveCollaborators(states, 101);
    expect(collabs).toHaveLength(2);
    expect(collabs[0]).toMatchObject({ name: 'Alice Mercer', isSelf: true });
    expect(collabs[1]).toMatchObject({ name: 'Bob Builder', isSelf: false });

    const css = buildAwarenessCursorCss(states, 101);
    expect(css).toContain('.yRemoteSelection-202');
    expect(css).toContain('.yRemoteSelectionHead-202::after');
    expect(css).toContain('content: "Bob Builder"');
    expect(css).not.toContain('.yRemoteSelectionHead-101');
  });

  it('displays online/offline presence indicators and cursor colors in Team sidebar', () => {
    const members: ProjectMember[] = [
      {
        id: 'm1',
        userId: 'user-a',
        username: 'alice_dev',
        email: 'alice@devsync.dev',
        fullName: 'Alice Mercer',
        role: 'OWNER',
        joinedAt: '2026-12-01T00:00:00Z',
      },
      {
        id: 'm2',
        userId: 'user-b',
        username: 'bob_dev',
        email: 'bob@devsync.dev',
        fullName: 'Bob Builder',
        role: 'EDITOR',
        joinedAt: '2026-12-01T00:00:00Z',
      },
      {
        id: 'm3',
        userId: 'user-c',
        username: 'carol_dev',
        email: 'carol@devsync.dev',
        fullName: 'Carol Chen',
        role: 'VIEWER',
        joinedAt: '2026-12-01T00:00:00Z',
      },
    ];

    const activeCollaborators: ActiveCollaborator[] = [
      {
        clientId: 101,
        userId: 'user-a',
        username: 'alice_dev',
        name: 'Alice Mercer',
        color: '#6366F1',
        role: 'OWNER',
        isSelf: true,
      },
      {
        clientId: 202,
        userId: 'user-b',
        username: 'bob_dev',
        name: 'Bob Builder',
        color: '#06B6D4',
        role: 'EDITOR',
        isSelf: false,
      },
    ];

    render(
      <IdeRightSidebar
        activeTab="collaborators"
        onTabChange={vi.fn()}
        selectedFile={null}
        members={members}
        activeCollaborators={activeCollaborators}
        currentUserId="user-a"
        isOwner={true}
        onManageCollaborators={vi.fn()}
      />,
    );

    expect(screen.getByText(/Active in File \(2\)/i)).toBeInTheDocument();
    expect(screen.getByText(/@bob_dev · Online/i)).toBeInTheDocument();
    expect(screen.getByText(/@carol_dev · Offline/i)).toBeInTheDocument();
  });

  it('normalizes VITE_WS_BASE_URL across Yjs, Rooms, and Interview WebSocket endpoints', () => {
    vi.stubEnv('VITE_WS_BASE_URL', 'wss://astrocode-backend.onrender.com/ws');
    expect(getYjsWebSocketBaseUrl()).toBe('wss://astrocode-backend.onrender.com/ws/yjs');
    expect(getRoomWebSocketUrl('room-1', 'tok')).toBe(
      'wss://astrocode-backend.onrender.com/ws/rooms/room-1?token=tok',
    );
    expect(getInterviewWebSocketUrl('int-1', 'tok')).toBe(
      'wss://astrocode-backend.onrender.com/ws/interviews/int-1?token=tok',
    );
    vi.unstubAllEnvs();
  });
});
