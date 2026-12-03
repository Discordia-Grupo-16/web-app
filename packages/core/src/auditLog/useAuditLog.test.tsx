// @vitest-environment jsdom
import type { ReactNode } from 'react';
import { act, renderHook, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { AuditLogEntry, AuditLogPage, PublicProfiles } from '@discordia/api';
import { PublicProfilesProvider, type PublicProfileSource } from '../profiles/PublicProfilesProvider';
import { useAuth } from '../session/AuthProvider';
import type { AuditLogSource, AuditPhrasePart } from './types';
import { useAuditLog } from './useAuditLog';

vi.mock('../session/AuthProvider', () => ({ useAuth: vi.fn() }));

const ME = { id: 'me', name: 'Milton', avatarUrl: 'me.png' };

const httpError = (status: number, detail?: string) => ({
    isAxiosError: true,
    response: { status, data: detail ? { detail } : {} },
});
const networkError = { isAxiosError: true };

const at = (id: string, minute: number, actor = 'ana', target = 'lucia'): AuditLogEntry => ({
    id,
    action: 'kick',
    actor_id: actor,
    target_user_id: target,
    target_role_name: null,
    ban_reason: null,
    mute_duration_seconds: null,
    muted_until: null,
    created_at: `2026-12-03T15:${String(minute).padStart(2, '0')}:00.000000Z`,
});

const pageOf = (data: AuditLogEntry[], hasMore = false): AuditLogPage => ({ data, meta: { has_more: hasMore } });

const profilesOf = (ids: string[]): PublicProfiles =>
    new Map(ids.map(id => [id, { id, name: id.toUpperCase(), avatarUrl: null, bio: null }]));

const setup = (getAuditLog: AuditLogSource['getAuditLog'], getPublicProfiles?: PublicProfileSource['getPublicProfiles']) => {
    const source: AuditLogSource = { getAuditLog: vi.fn(getAuditLog) };
    const profiles: PublicProfileSource = {
        getPublicProfiles: vi.fn(getPublicProfiles ?? (async (ids: string[]) => profilesOf(ids))),
        peekPublicProfile: vi.fn(() => undefined),
    };
    const wrapper = ({ children }: { children: ReactNode }) => (
        <PublicProfilesProvider source={profiles}>{children}</PublicProfilesProvider>
    );
    return { source, profiles, wrapper };
};

const ids = (result: { current: { entries: { id: string }[] } }) => result.current.entries.map(e => e.id);

const personOf = (part: AuditPhrasePart | undefined) => (part?.kind === 'person' ? part.person : undefined);

beforeEach(() => {
    vi.mocked(useAuth).mockReturnValue({ user: ME } as unknown as ReturnType<typeof useAuth>);
});

describe('useAuditLog', () => {
    it('disabled asks for nothing', async () => {
        const { source, wrapper } = setup(async () => pageOf([at('a', 10)]));

        const { result } = renderHook(() => useAuditLog({ source, serverId: 'srv', enabled: false }), { wrapper });

        await act(async () => undefined);
        expect(source.getAuditLog).not.toHaveBeenCalled();
        expect(result.current.entries).toEqual([]);
    });

    it('loads the first page', async () => {
        const { source, wrapper } = setup(async () => pageOf([at('b', 20), at('a', 10)], true));

        const { result } = renderHook(() => useAuditLog({ source, serverId: 'srv', enabled: true }), { wrapper });

        await waitFor(() => expect(result.current.entries).toHaveLength(2));
        expect(ids(result)).toEqual(['b', 'a']);
        expect(result.current.hasMore).toBe(true);
        expect(result.current.loading).toBe(false);
        expect(source.getAuditLog).toHaveBeenCalledWith('srv');
        await waitFor(() => expect(personOf(result.current.entries[0].phrase[0])).toEqual({ status: 'ready', name: 'ANA', avatarUrl: null }));
    });

    it('loadMore keeps what was loaded on failure', async () => {
        const { source, wrapper } = setup(async (_serverId, before) => {
            if (before) throw networkError;
            return pageOf([at('b', 20), at('a', 10)], true);
        });
        const { result } = renderHook(() => useAuditLog({ source, serverId: 'srv', enabled: true }), { wrapper });
        await waitFor(() => expect(result.current.entries).toHaveLength(2));

        act(() => result.current.loadMore());

        await waitFor(() => expect(result.current.loadMoreFailure).toBe('network'));
        expect(source.getAuditLog).toHaveBeenLastCalledWith('srv', 'a');
        expect(ids(result)).toEqual(['b', 'a']);
        expect(result.current.failure).toBeNull();
    });

    it('loadMore appends the older page', async () => {
        const { source, wrapper } = setup(async (_serverId, before) =>
            before ? pageOf([at('a', 10)]) : pageOf([at('c', 30), at('b', 20)], true),
        );
        const { result } = renderHook(() => useAuditLog({ source, serverId: 'srv', enabled: true }), { wrapper });
        await waitFor(() => expect(result.current.entries).toHaveLength(2));

        act(() => result.current.loadMore());

        await waitFor(() => expect(ids(result)).toEqual(['c', 'b', 'a']));
        expect(result.current.hasMore).toBe(false);
    });

    it('refresh merges on top', async () => {
        let newest = pageOf([at('b', 20), at('a', 10)]);
        const { source, wrapper } = setup(async () => newest);
        const { result } = renderHook(() => useAuditLog({ source, serverId: 'srv', enabled: true }), { wrapper });
        await waitFor(() => expect(result.current.entries).toHaveLength(2));

        newest = pageOf([at('c', 30), at('b', 20), at('a', 10)]);
        act(() => result.current.refresh());

        await waitFor(() => expect(ids(result)).toEqual(['c', 'b', 'a']));
    });

    it('403 is forbidden and calls onAccessLost', async () => {
        const onAccessLost = vi.fn();
        const { source, wrapper } = setup(async () => {
            throw httpError(403, 'No tenés permiso para ver el registro de auditoría');
        });

        const { result } = renderHook(
            () => useAuditLog({ source, serverId: 'srv', enabled: true, onAccessLost }),
            { wrapper },
        );

        await waitFor(() => expect(result.current.failure).toBe('forbidden'));
        expect(onAccessLost).toHaveBeenCalled();
        expect(result.current.entries).toEqual([]);
    });

    it('a 403 on refresh empties what was loaded', async () => {
        let fail = false;
        const onAccessLost = vi.fn();
        const { source, wrapper } = setup(async () => {
            if (fail) throw httpError(403, 'El servidor está suspendido');
            return pageOf([at('a', 10)]);
        });
        const { result } = renderHook(
            () => useAuditLog({ source, serverId: 'srv', enabled: true, onAccessLost }),
            { wrapper },
        );
        await waitFor(() => expect(result.current.entries).toHaveLength(1));

        fail = true;
        act(() => result.current.refresh());

        await waitFor(() => expect(result.current.failure).toBe('suspended'));
        expect(result.current.entries).toEqual([]);
        expect(onAccessLost).toHaveBeenCalled();
    });

    it('404 calls onServerGone', async () => {
        const onServerGone = vi.fn();
        const { source, wrapper } = setup(async () => {
            throw httpError(404);
        });

        const { result } = renderHook(
            () => useAuditLog({ source, serverId: 'srv', enabled: true, onServerGone }),
            { wrapper },
        );

        await waitFor(() => expect(result.current.failure).toBe('server-gone'));
        expect(onServerGone).toHaveBeenCalled();
    });

    it('network failure keeps the entries', async () => {
        let fail = false;
        const { source, wrapper } = setup(async () => {
            if (fail) throw networkError;
            return pageOf([at('a', 10)]);
        });
        const { result } = renderHook(() => useAuditLog({ source, serverId: 'srv', enabled: true }), { wrapper });
        await waitFor(() => expect(result.current.entries).toHaveLength(1));

        fail = true;
        act(() => result.current.refresh());

        await waitFor(() => expect(result.current.failure).toBe('network'));
        expect(ids(result)).toEqual(['a']);

        fail = false;
        act(() => result.current.retry());
        await waitFor(() => expect(result.current.failure).toBeNull());
        expect(ids(result)).toEqual(['a']);
    });

    it('failed profiles are asked again on refresh', async () => {
        let identityDown = true;
        const { source, profiles, wrapper } = setup(
            async () => pageOf([at('a', 10)]),
            async (asked: string[]) => {
                if (identityDown) throw networkError;
                return profilesOf(asked);
            },
        );
        const { result } = renderHook(() => useAuditLog({ source, serverId: 'srv', enabled: true }), { wrapper });
        await waitFor(() => expect(result.current.entries).toHaveLength(1));
        await waitFor(() => expect(personOf(result.current.entries[0].phrase[0])).toEqual({ status: 'unavailable' }));

        identityDown = false;
        act(() => result.current.refresh());

        await waitFor(() => expect(personOf(result.current.entries[0].phrase[0])).toEqual({ status: 'ready', name: 'ANA', avatarUrl: null }));
        expect(vi.mocked(profiles.getPublicProfiles).mock.calls.length).toBeGreaterThanOrEqual(2);
    });

    it('the own user comes from the session', async () => {
        const { source, profiles, wrapper } = setup(async () => pageOf([at('a', 10, 'me', 'lucia')]));

        const { result } = renderHook(() => useAuditLog({ source, serverId: 'srv', enabled: true }), { wrapper });

        await waitFor(() => expect(result.current.entries).toHaveLength(1));
        expect(personOf(result.current.entries[0].phrase[0])).toEqual({ status: 'ready', name: 'Milton', avatarUrl: 'me.png' });
        await waitFor(() => expect(profiles.getPublicProfiles).toHaveBeenCalled());
        expect(vi.mocked(profiles.getPublicProfiles).mock.calls.flatMap(([asked]) => asked)).not.toContain('me');
    });
});
