// @vitest-environment jsdom
import { renderHook, waitFor } from '@testing-library/react';
import type { ReactNode } from 'react';
import { describe, expect, it, vi } from 'vitest';
import type { PublicUser, Role, ServerMember } from '@discordia/api';
import { PublicProfilesProvider, type PublicProfileSource } from '../profiles/PublicProfilesProvider';
import { useMentionDirectory } from './useMentionDirectory';

const role = (id: string, name: string): Role => ({
    id, server_id: 's1', name, is_default: false, permissions: 0, permission_names: [], position: 1, created_at: '2026-01-01T00:00:00Z',
});
const member = (userId: string, roles: Role[] = []): ServerMember => ({
    user_id: userId,
    joined_at: '2026-01-01T00:00:00Z',
    muted_until: null,
    roles,
});
const profile = (id: string, name: string): PublicUser => ({ id, name, avatarUrl: null, bio: null });

const MODS = role('r-mods', 'Moderador');
const PROFILES = new Map([
    ['ana', profile('ana', 'Ana')],
    ['beto', profile('beto', 'Beto')],
    ['gone', profile('gone', 'Ex miembro')],
]);

const setup = () => {
    const source: PublicProfileSource = {
        getPublicProfiles: vi.fn(async (ids: string[]) => new Map(ids.map((id) => [id, PROFILES.get(id) ?? null]))),
        peekPublicProfile: () => undefined,
    };
    const wrapper = ({ children }: { children: ReactNode }) => <PublicProfilesProvider source={source}>{children}</PublicProfilesProvider>;
    return { source, wrapper };
};

describe('useMentionDirectory', () => {
    const members = [member('me', [MODS]), member('beto'), member('ana')];
    const me = { id: 'me', name: 'Yo' };

    it('offers the other members by name, the roles, and my roles', async () => {
        const { wrapper } = setup();

        const { result } = renderHook(() => useMentionDirectory(members, [MODS], me), { wrapper });

        await waitFor(() => expect(result.current.users).toHaveLength(2));
        expect(result.current.users).toEqual([{ id: 'ana', label: 'Ana' }, { id: 'beto', label: 'Beto' }]);
        expect(result.current.roles).toEqual([{ id: 'r-mods', label: 'Moderador' }]);
        expect(result.current.myRoleIds).toEqual(['r-mods']);
    });

    it('names come from the profiles, the session for the user, and the roles; ids without case', async () => {
        const { wrapper } = setup();

        const { result } = renderHook(() => useMentionDirectory(members, [MODS], me, ['gone']), { wrapper });

        await waitFor(() => expect(result.current.names.user('gone')).toBe('Ex miembro'));
        expect(result.current.names.user('ana')).toBe('Ana');
        expect(result.current.names.user('ME')).toBe('Yo');
        expect(result.current.names.role('R-MODS')).toBe('Moderador');
        expect(result.current.names.user('nobody')).toBeUndefined();
    });

    it('does not ask for the profile of the user, nor offer them', async () => {
        const { source, wrapper } = setup();

        const { result } = renderHook(() => useMentionDirectory(members, [], me), { wrapper });

        await waitFor(() => expect(result.current.users).toHaveLength(2));
        expect(vi.mocked(source.getPublicProfiles).mock.calls.flatMap(([ids]) => ids)).not.toContain('me');
    });
});
