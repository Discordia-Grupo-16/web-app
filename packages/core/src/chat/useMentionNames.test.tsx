// @vitest-environment jsdom
import { renderHook, waitFor } from '@testing-library/react';
import type { ReactNode } from 'react';
import { describe, expect, it, vi } from 'vitest';
import type { PublicUser } from '@discordia/api';
import { PublicProfilesProvider, type PublicProfileSource } from '../profiles/PublicProfilesProvider';
import { useMentionNames } from './useMentionNames';

const ANA = '11111111-1111-4111-8111-111111111111';
const ME = '22222222-2222-4222-8222-222222222222';
const MODS = '33333333-3333-4333-8333-333333333333';

const profile = (id: string, name: string): PublicUser => ({ id, name, avatarUrl: null, bio: null });

const setup = () => {
    const source: PublicProfileSource = {
        getPublicProfiles: vi.fn(async (ids: string[]) => new Map(ids.map((id) => [id, id === ANA ? profile(ANA, 'Ana') : null]))),
        peekPublicProfile: () => undefined,
    };
    const wrapper = ({ children }: { children: ReactNode }) => <PublicProfilesProvider source={source}>{children}</PublicProfilesProvider>;
    return { source, wrapper };
};

describe('useMentionNames', () => {
    const contents = [`<@${ANA}> hola <@${ME}> <@&${MODS}>`];

    it('names the mentioned users from their profiles, the user from the session and the roles from the list', async () => {
        const { wrapper } = setup();

        const { result } = renderHook(() => useMentionNames(contents, [{ id: MODS, name: 'Moderador' }], { id: ME, name: 'Milton' }), {
            wrapper,
        });

        await waitFor(() => expect(result.current.user(ANA)).toBe('Ana'));
        expect(result.current.user(ME.toUpperCase())).toBe('Milton');
        expect(result.current.role(MODS)).toBe('Moderador');
    });

    it('asks only for the profiles of the mentioned users, not for the own one', async () => {
        const { source, wrapper } = setup();

        renderHook(() => useMentionNames(contents, [], { id: ME, name: 'Milton' }), { wrapper });

        await waitFor(() => expect(source.getPublicProfiles).toHaveBeenCalled());
        expect(source.getPublicProfiles).toHaveBeenCalledWith([ANA]);
    });

    it('without the roles, a role mark has no name', () => {
        const { wrapper } = setup();

        const { result } = renderHook(() => useMentionNames(contents), { wrapper });

        expect(result.current.role(MODS)).toBeUndefined();
    });
});
