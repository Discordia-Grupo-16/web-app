import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { PublicProfilesProvider, type PublicProfileSource } from '@discordia/core';
import type { MessageDto, PublicProfiles, Role } from '@discordia/api';
import { messagesService } from '@/shared/api';
import { SearchPanel } from './SearchPanel';

const ANA = '11111111-1111-4111-8111-111111111111';
const MODS = '33333333-3333-4333-8333-333333333333';

vi.mock('@discordia/core', async (importOriginal) => ({
    ...(await importOriginal<typeof import('@discordia/core')>()),
    useAuth: () => ({ user: { id: 'me', email: 'me@example.com', name: 'Yo', role: 'user' } }),
}));
vi.mock('@/shared/api', () => ({
    membersService: { listMembers: vi.fn(async () => []) },
    messagesService: { searchMessages: vi.fn() },
}));

const mods: Role = {
    id: MODS, server_id: 'srv', name: 'Moderador', is_default: false,
    permissions: 0, permission_names: [], position: 1, created_at: '2026-10-01T00:00:00Z',
};

const result: MessageDto = {
    messageId: 'm1', channelId: 'c1', serverId: 'srv', authorId: ANA, clientMessageId: 'c-m1',
    content: `hola <@${ANA}> y <@&${MODS}>`, createdAt: '2026-11-28T12:00:00Z', editedAt: null,
    reactions: [], reactionsVersion: 0,
    mentions: { userIds: [ANA], roleIds: [MODS], everyone: false },
};

// Ana is not passed as a member: her name has to be asked for because the result mentions her.
const profiles: PublicProfiles = new Map([[ANA, { id: ANA, name: 'Ana María', avatarUrl: null, bio: null }]]);
const source: PublicProfileSource = { getPublicProfiles: async () => profiles, peekPublicProfile: () => undefined };

describe('SearchPanel with mentions (SCRUM-47)', () => {
    beforeEach(() => {
        vi.mocked(messagesService.searchMessages).mockResolvedValue({ data: [result], hasMore: false });
    });

    // The marks stay in the content as `chat` stores them: a result must read like the message in the
    // chat, with names, and never show an id.
    it('shows the names of the mentions in a result instead of the marks', async () => {
        render(
            <PublicProfilesProvider source={source}>
                <SearchPanel serverId="srv" onClose={vi.fn()} roles={[mods]} />
            </PublicProfilesProvider>,
        );

        await userEvent.type(screen.getByPlaceholderText('Buscar mensajes…'), 'hola{Enter}');

        expect(await screen.findByText('@Ana María')).toBeInTheDocument();
        expect(screen.getByText('@Moderador')).toBeInTheDocument();
        expect(screen.queryByText(/<@/)).not.toBeInTheDocument();
    });
});
