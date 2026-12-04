import { cleanup, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { CONNECT, MENTION_EVERYONE, PERMISSION_COPY, PublicProfilesProvider, SEND_MESSAGES, UnreadContext, VIEW_CHANNEL } from '@discordia/core';
import type { Channel, Server } from '@discordia/api';
import { CurrentServerProvider } from '@/features/servers';
import { reportSource, membersService, rolesService, serversService } from '@/shared/api';
import { ChannelRoute } from './ChannelRoute';

vi.mock('@/shared/api', () => ({
    reportSource: {
        hasPendingReport: vi.fn(async () => false),
        createReport: vi.fn(),
        listReportGroups: vi.fn(),
        getPendingGroupCount: vi.fn(async () => 0),
        reviewReportGroup: vi.fn(),
        getReportSnapshots: vi.fn(async () => []),
    },
    serversService: { getServer: vi.fn() },
    // The members and roles are for the mentions (SCRUM-47); this test does not look at them.
    membersService: { listMembers: vi.fn(async () => []) },
    rolesService: { listRoles: vi.fn(async () => []) },
}));
// El chat real abre un socket: no es lo que este test mira.
vi.mock('@/features/chat', () => ({
    ChatPanel: ({
        channelName,
        canSendMessages,
        mutedUntil,
        canMentionEveryone,
        onReportMessage,
    }: {
        channelName: string;
        canSendMessages: boolean;
        mutedUntil?: string | null;
        canMentionEveryone?: boolean;
        onReportMessage?: (message: unknown) => void;
    }) => (
        <>
            <p>chat de {channelName}</p>
            <div>{canSendMessages ? 'puede escribir' : PERMISSION_COPY.cannotSendMessage(channelName)}</div>
            {mutedUntil && <div>silenciado hasta {mutedUntil}</div>}
            <div>{canMentionEveryone ? 'puede mencionar a todos' : 'no puede mencionar a todos'}</div>
            <button
                onClick={() =>
                    onReportMessage?.({
                        messageId: 'm1',
                        clientMessageId: 'cm1',
                        channelId: 'c1',
                        serverId: 'srv',
                        authorId: 'milton',
                        content: 'Ese libro es para idiotas',
                        createdAt: '2026-12-01T18:05:00Z',
                    })
                }
            >
                reportar el mensaje
            </button>
        </>
    ),
    SearchPanel: ({ members, roles }: { members?: unknown[]; roles?: unknown[] }) => (
        <p>búsqueda con {members?.length ?? 0} miembros y {roles?.length ?? 0} roles</p>
    ),
}));
vi.mock('@/features/voice', () => ({
    VoiceChannelPanel: ({ channel, canJoin }: { channel: { id: string; serverId: string; name: string }; canJoin: boolean }) => (
        <>
            <p>voz de {channel.name} en {channel.serverId}</p>
            {canJoin ? <button>Unirse</button> : <p>sin permiso para unirse</p>}
        </>
    ),
}));

const channel = (id: string, name: string, type: Channel['type']): Channel => ({
    id,
    server_id: 'srv',
    name,
    type,
    topic: null,
    category_id: null,
    position: 0,
    created_at: '2026-10-01T00:00:00Z',
});

const server = (myPermissions = VIEW_CHANNEL | SEND_MESSAGES | CONNECT, myMutedUntil: string | null = null): Server => ({
    id: 'srv',
    name: 'Discordia',
    description: null,
    owner_id: 'owner',
    avatar_url: null, banner_url: null,
    created_at: '2026-10-01T00:00:00Z',
    my_permissions: myPermissions,
    my_permission_names: [],
    my_muted_until: myMutedUntil,
    channels: [channel('c1', 'general', 'text'), channel('c2', 'lobby', 'voice')],
    categories: [],
});

const setActiveChannel = vi.fn();

const profiles = { getPublicProfiles: async () => new Map(), peekPublicProfile: () => undefined };

const renderAt = (channelId: string) =>
    render(
        <PublicProfilesProvider source={profiles}>
        <UnreadContext.Provider value={{ state: { byChannel: {} }, setActiveChannel, markAllRead: vi.fn() }}>
            <MemoryRouter initialEntries={[`/servers/srv/channels/${channelId}`]}>
                <Routes>
                    <Route
                        path="/servers/:serverId/channels/:channelId"
                        element={<CurrentServerProvider><ChannelRoute /></CurrentServerProvider>}
                    />
                </Routes>
            </MemoryRouter>
        </UnreadContext.Provider>
        </PublicProfilesProvider>,
    );

const setVisibility = (state: DocumentVisibilityState) => {
    Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => state });
    document.dispatchEvent(new Event('visibilitychange'));
};

describe('ChannelRoute', () => {
    beforeEach(() => {
        vi.clearAllMocks();
        vi.mocked(serversService.getServer).mockResolvedValue(server());
    });

    it('shows the voice panel for a voice channel', async () => {
        renderAt('c2');

        expect(await screen.findByText('voz de lobby en srv')).toBeInTheDocument();
        expect(screen.queryByText(/chat de/)).not.toBeInTheDocument();
    });

    it('shows the chat for a text channel', async () => {
        renderAt('c1');

        expect(await screen.findByText('chat de general')).toBeInTheDocument();
        expect(screen.queryByText(/voz de/)).not.toBeInTheDocument();
    });

    // Only a text channel has messages to be notified of (chat answers 400 for the others, SCRUM-78)
    // or to search (SCRUM-50). Both share the header, and neither may push the other out.
    it('offers the notifications and the search of a text channel in its header, and neither of a voice one', async () => {
        renderAt('c1');
        expect(await screen.findByRole('button', { name: 'Notificaciones del canal' })).toBeInTheDocument();
        expect(screen.getByRole('button', { name: 'Buscar mensajes' })).toBeInTheDocument();
        cleanup();

        renderAt('c2');
        await screen.findByText('voz de lobby en srv');
        expect(screen.queryByRole('button', { name: 'Notificaciones del canal' })).not.toBeInTheDocument();
        expect(screen.queryByRole('button', { name: 'Buscar mensajes' })).not.toBeInTheDocument();
    });
});

describe('ChannelRoute and the search', () => {
    beforeEach(() => {
        vi.clearAllMocks();
        vi.mocked(serversService.getServer).mockResolvedValue(server());
    });
    afterEach(() => {
        vi.mocked(membersService.listMembers).mockImplementation(async () => []);
        vi.mocked(rolesService.listRoles).mockImplementation(async () => []);
    });

    // The results carry the same mention marks as the chat: without the members and roles of the
    // server they could not be shown by name (SCRUM-47).
    it('gives the search the members and roles of the server', async () => {
        vi.mocked(membersService.listMembers).mockResolvedValue([{ user_id: 'u1', joined_at: '2026-10-01T00:00:00Z', roles: [], muted_until: null }]);
        vi.mocked(rolesService.listRoles).mockResolvedValue([
            { id: 'r1', server_id: 'srv', name: 'Mods', is_default: false, permissions: 0, permission_names: [], position: 1, created_at: '2026-10-01T00:00:00Z' },
        ]);
        renderAt('c1');

        await userEvent.click(await screen.findByRole('button', { name: 'Buscar mensajes' }));

        expect(await screen.findByText('búsqueda con 1 miembros y 1 roles')).toBeInTheDocument();
    });
});

describe('ChannelRoute y SEND_MESSAGES', () => {
    beforeEach(() => {
        vi.clearAllMocks();
    });

    it('con el permiso, el compositor se puede usar', async () => {
        vi.mocked(serversService.getServer).mockResolvedValue(server(VIEW_CHANNEL | SEND_MESSAGES));

        renderAt('c1');

        expect(await screen.findByText('puede escribir')).toBeInTheDocument();
    });

    it('sin el permiso, dice por qué', async () => {
        vi.mocked(serversService.getServer).mockResolvedValue(server(VIEW_CHANNEL));

        renderAt('c1');

        expect(
            await screen.findByText(PERMISSION_COPY.cannotSendMessage('general')),
        ).toBeInTheDocument();
    });

    it('refresca el permiso sin cambiar de canal ni recargar', async () => {
        // Es lo que SCRUM-61 tiene que mostrar en la demo: cambiarle el rol a
        // alguien y ver el efecto. Y es el punto 2 del DoD: el mobile ya lo
        // hacía, así que sin esto las dos plataformas no hacen lo mismo.
        vi.mocked(serversService.getServer).mockResolvedValue(server(VIEW_CHANNEL | SEND_MESSAGES));
        renderAt('c1');
        await screen.findByText('puede escribir');

        vi.mocked(serversService.getServer).mockResolvedValue(server(VIEW_CHANNEL));
        document.dispatchEvent(new Event('visibilitychange'));

        await waitFor(() =>
            expect(
                screen.getByText(PERMISSION_COPY.cannotSendMessage('general')),
            ).toBeInTheDocument(),
        );
    });
});

describe('ChannelRoute y el silencio de un moderador (SCRUM-71)', () => {
    beforeEach(() => {
        vi.clearAllMocks();
    });

    it('con el silencio vigente, bloquea el compositor aunque tenga SEND_MESSAGES y le pasa la hora', async () => {
        const until = '2099-01-01T15:30:00Z';
        vi.mocked(serversService.getServer).mockResolvedValue(server(VIEW_CHANNEL | SEND_MESSAGES, until));

        renderAt('c1');

        expect(await screen.findByText(PERMISSION_COPY.cannotSendMessage('general'))).toBeInTheDocument();
        expect(screen.getByText(`silenciado hasta ${until}`)).toBeInTheDocument();
        expect(screen.queryByText('puede escribir')).not.toBeInTheDocument();
    });

    it('con el silencio vencido, el compositor se puede usar', async () => {
        vi.mocked(serversService.getServer).mockResolvedValue(
            server(VIEW_CHANNEL | SEND_MESSAGES, '2020-01-01T15:30:00Z'),
        );

        renderAt('c1');

        expect(await screen.findByText('puede escribir')).toBeInTheDocument();
        expect(screen.queryByText(/silenciado hasta/)).not.toBeInTheDocument();
    });

    it('libera el compositor solo cuando vence, sin que llegue nada del servidor', async () => {
        const until = new Date(Date.now() + 1200).toISOString();
        vi.mocked(serversService.getServer).mockResolvedValue(server(VIEW_CHANNEL | SEND_MESSAGES, until));
        renderAt('c1');
        await screen.findByText(PERMISSION_COPY.cannotSendMessage('general'));

        await waitFor(() => expect(screen.getByText('puede escribir')).toBeInTheDocument(), { timeout: 3000 });
        expect(screen.queryByText(/silenciado hasta/)).not.toBeInTheDocument();
    });

    it('se silencia al llegar el aviso de permisos, sin cambiar de canal', async () => {
        vi.mocked(serversService.getServer).mockResolvedValue(server(VIEW_CHANNEL | SEND_MESSAGES));
        renderAt('c1');
        await screen.findByText('puede escribir');

        vi.mocked(serversService.getServer).mockResolvedValue(
            server(VIEW_CHANNEL | SEND_MESSAGES, '2099-01-01T15:30:00Z'),
        );
        document.dispatchEvent(new Event('visibilitychange'));

        await waitFor(() =>
            expect(screen.getByText(PERMISSION_COPY.cannotSendMessage('general'))).toBeInTheDocument(),
        );
    });
});

describe('ChannelRoute y CONNECT (CA2 de SCRUM-51, Unirse a canal de voz de servidor)', () => {
    beforeEach(() => {
        vi.clearAllMocks();
    });

    it('sin CONNECT no ofrece unirse', async () => {
        vi.mocked(serversService.getServer).mockResolvedValue(server(VIEW_CHANNEL | SEND_MESSAGES));

        renderAt('c2');

        expect(await screen.findByText('sin permiso para unirse')).toBeInTheDocument();
        expect(screen.queryByRole('button', { name: 'Unirse' })).not.toBeInTheDocument();
    });

    it('con VIEW_CHANNEL y CONNECT ofrece unirse', async () => {
        vi.mocked(serversService.getServer).mockResolvedValue(server(VIEW_CHANNEL | CONNECT));

        renderAt('c2');

        expect(await screen.findByRole('button', { name: 'Unirse' })).toBeInTheDocument();
    });

    it('deja de ofrecer unirse cuando el poll trae el servidor sin CONNECT', async () => {
        vi.mocked(serversService.getServer).mockResolvedValue(server(VIEW_CHANNEL | CONNECT));
        renderAt('c2');
        await screen.findByRole('button', { name: 'Unirse' });

        vi.mocked(serversService.getServer).mockResolvedValue(server(VIEW_CHANNEL));
        document.dispatchEvent(new Event('visibilitychange'));

        await waitFor(() => expect(screen.getByText('sin permiso para unirse')).toBeInTheDocument());
        expect(screen.queryByRole('button', { name: 'Unirse' })).not.toBeInTheDocument();
    });

    // The channel is reported from an effect that runs right after the render that shows it. Before the
    // server loads it is reported once as ('', false), with no channel yet. findByText resolves as soon as
    // the text is in the DOM, which can be before that effect runs: on a loaded machine the assertion used
    // to see the earlier ('', false) and fail about 1 run in 20. The guard itself never reported a hidden
    // tab as visible. So these tests wait for the call instead of assuming it already happened.
    describe('reading the channel', () => {
        beforeEach(() => {
            // Its own server: without it the group depended on the mock the previous test left behind.
            vi.mocked(serversService.getServer).mockResolvedValue(server());
        });

        afterEach(() => {
            // Unmount first: restoring the visibility with the route still mounted made it report the
            // channel as visible and refetch the server after the test was over.
            cleanup();
            setVisibility('visible');
        });

        it('reports a text channel as open and visible while the user looks at it', async () => {
            renderAt('c1');
            await screen.findByText('chat de general');

            await waitFor(() => expect(setActiveChannel).toHaveBeenLastCalledWith('c1', true));
        });

        it('does not report it as visible while the tab is in the background', async () => {
            setVisibility('hidden');
            renderAt('c1');
            await screen.findByText('chat de general');

            await waitFor(() => expect(setActiveChannel).toHaveBeenLastCalledWith('c1', false));
            // What matters is that it is never reported as visible, at any point: a visible report is
            // what sends markRead and switches the indicator off for messages nobody saw.
            expect(setActiveChannel).not.toHaveBeenCalledWith('c1', true);
        });

        it('a voice channel is never read: it has no messages', async () => {
            renderAt('c2');
            await screen.findByText('voz de lobby en srv');

            expect(setActiveChannel).not.toHaveBeenCalledWith('c2', true);
        });
    });

    it('opens the report dialog with the message from the chat', async () => {
        const user = userEvent.setup();
        renderAt('c1');

        await user.click(await screen.findByRole('button', { name: 'reportar el mensaje' }));

        expect(await screen.findByRole('heading', { name: 'Reportar mensaje' })).toBeInTheDocument();
        expect(screen.getByText('Ese libro es para idiotas')).toBeInTheDocument();
        expect(reportSource.hasPendingReport).toHaveBeenCalledWith('srv', 'message', 'm1');
    });
});

describe('ChannelRoute y MENTION_EVERYONE (SCRUM-47)', () => {
    beforeEach(() => {
        vi.clearAllMocks();
    });

    it('le pasa el permiso al chat, para ofrecer o no los roles y @everyone', async () => {
        vi.mocked(serversService.getServer).mockResolvedValue(server(VIEW_CHANNEL | SEND_MESSAGES | MENTION_EVERYONE));
        renderAt('c1');
        expect(await screen.findByText('puede mencionar a todos')).toBeInTheDocument();
    });

    it('sin el permiso, no', async () => {
        vi.mocked(serversService.getServer).mockResolvedValue(server(VIEW_CHANNEL | SEND_MESSAGES));
        renderAt('c1');
        expect(await screen.findByText('no puede mencionar a todos')).toBeInTheDocument();
    });
});
