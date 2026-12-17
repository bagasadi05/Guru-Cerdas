import { describe, it, expect, vi, beforeEach } from 'vitest';
import type { QueuedMutation } from '../../src/services/offline/types';

const { mockGetSession, mockFrom } = vi.hoisted(() => ({
  mockGetSession: vi.fn(),
  mockFrom: vi.fn(),
}));

vi.mock('../../src/services/supabase', () => ({
  supabase: {
    auth: {
      getSession: mockGetSession,
      refreshSession: vi.fn(),
    },
    from: mockFrom,
  },
}));

vi.mock('../../src/services/logger', () => ({
  logger: {
    info: vi.fn(),
    warn: vi.fn(),
    error: vi.fn(),
  },
}));

import { processMutation } from '../../src/services/offline/functionalQueue';

function createUpdateMutation(overrides: Partial<QueuedMutation> = {}): QueuedMutation {
  return {
    id: 'mut-conflict-1',
    table: 'tasks',
    operation: 'update',
    payload: {
      id: 'task-1',
      title: 'Tugas Offline Lama',
      notes: 'Catatan offline',
      _localTimestamp: '2026-12-16T08:00:00Z',
    },
    status: 'pending',
    retryCount: 0,
    maxRetries: 3,
    createdAt: Date.parse('2026-12-16T08:00:00Z'),
    userId: 'teacher-1',
    ...overrides,
  };
}

describe('functionalQueue — Live Offline Conflict Resolution', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockGetSession.mockResolvedValue({
      data: { session: { access_token: 'tok', user: { id: 'teacher-1' } } },
    });
  });

  it('merges conflicting server and local state by default and strips internal _localTimestamp', async () => {
    const serverRow = {
      id: 'task-1',
      title: 'Tugas Server Lebih Baru',
      notes: 'Catatan server terbaru',
      updated_at: '2026-12-16T09:30:00Z',
    };
    const mockMatch = vi.fn().mockResolvedValue({ data: null, error: null });
    const mockUpdate = vi.fn((_payload: Record<string, unknown>) => ({ match: mockMatch }));
    mockFrom.mockReturnValue({
      select: vi.fn(() => ({
        eq: vi.fn(() => ({
          maybeSingle: vi.fn().mockResolvedValue({ data: serverRow, error: null }),
        })),
      })),
      update: mockUpdate,
    });

    const ok = await processMutation(createUpdateMutation());
    expect(ok).toBe(true);
    expect(mockUpdate).toHaveBeenCalledTimes(1);
    const sentPayload = mockUpdate.mock.calls[0]?.[0] ?? {};
    expect(sentPayload.title).toBe('Tugas Server Lebih Baru');
    expect(sentPayload._localTimestamp).toBeUndefined();
    expect(mockMatch).toHaveBeenCalledWith({ id: 'task-1' });
  });

  it('skips server overwrite when conflictStrategy is server_wins and server row is newer', async () => {
    const serverRow = {
      id: 'task-1',
      title: 'Versi Server',
      updated_at: '2026-12-16T10:00:00Z',
    };
    const mockUpdate = vi.fn();
    mockFrom.mockReturnValue({
      select: vi.fn(() => ({
        eq: vi.fn(() => ({
          maybeSingle: vi.fn().mockResolvedValue({ data: serverRow, error: null }),
        })),
      })),
      update: mockUpdate,
    });

    const ok = await processMutation(createUpdateMutation({ conflictStrategy: 'server_wins' }));
    expect(ok).toBe(true);
    expect(mockUpdate).not.toHaveBeenCalled();
  });

  it('applies local payload without internal fields when conflictStrategy is local_wins', async () => {
    const serverRow = {
      id: 'task-1',
      title: 'Versi Server',
      updated_at: '2026-12-16T10:00:00Z',
    };
    const mockMatch = vi.fn().mockResolvedValue({ data: null, error: null });
    const mockUpdate = vi.fn(() => ({ match: mockMatch }));
    mockFrom.mockReturnValue({
      select: vi.fn(() => ({
        eq: vi.fn(() => ({
          maybeSingle: vi.fn().mockResolvedValue({ data: serverRow, error: null }),
        })),
      })),
      update: mockUpdate,
    });

    const ok = await processMutation(createUpdateMutation({ conflictStrategy: 'local_wins' }));
    expect(ok).toBe(true);
    expect(mockUpdate).toHaveBeenCalledWith({
      id: 'task-1',
      title: 'Tugas Offline Lama',
      notes: 'Catatan offline',
    });
  });

  it('throws coded CONFLICT_MANUAL error when conflictStrategy is manual', async () => {
    const serverRow = {
      id: 'task-1',
      title: 'Versi Server',
      updated_at: '2026-12-16T10:00:00Z',
    };
    const mockUpdate = vi.fn();
    mockFrom.mockReturnValue({
      select: vi.fn(() => ({
        eq: vi.fn(() => ({
          maybeSingle: vi.fn().mockResolvedValue({ data: serverRow, error: null }),
        })),
      })),
      update: mockUpdate,
    });

    await expect(
      processMutation(createUpdateMutation({ conflictStrategy: 'manual' }))
    ).rejects.toMatchObject({ code: 'CONFLICT_MANUAL' });
    expect(mockUpdate).not.toHaveBeenCalled();
  });

  it('proceeds directly with sanitized local update when no conflict exists', async () => {
    const olderServerRow = {
      id: 'task-1',
      title: 'Versi Server Lama',
      updated_at: '2026-12-16T07:00:00Z',
    };
    const mockMatch = vi.fn().mockResolvedValue({ data: null, error: null });
    const mockUpdate = vi.fn(() => ({ match: mockMatch }));
    mockFrom.mockReturnValue({
      select: vi.fn(() => ({
        eq: vi.fn(() => ({
          maybeSingle: vi.fn().mockResolvedValue({ data: olderServerRow, error: null }),
        })),
      })),
      update: mockUpdate,
    });

    const ok = await processMutation(createUpdateMutation());
    expect(ok).toBe(true);
    expect(mockUpdate).toHaveBeenCalledWith({
      id: 'task-1',
      title: 'Tugas Offline Lama',
      notes: 'Catatan offline',
    });
  });
});
