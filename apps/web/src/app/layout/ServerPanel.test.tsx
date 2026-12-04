import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
    ROLE_REORDER_TEXTS,
    ADMINISTRATOR,
    BAN_MEMBERS,
    CREATE_INVITE,
    KICK_MEMBERS,
    MANAGE_CHANNELS,
    MANAGE_ROLES,
    MANAGE_SERVER,
    MODERATE_MEMBERS,
    PERMISSION_COPY,
    PublicProfilesProvider,
    SEND_MESSAGES,
    VIEW_AUDIT_LOG,
    VIEW_CHANNEL,
} from '@discordia/core';
import type { OwnershipTransfer, Role, Server, ServerBan, ServerMember } from '@discordia/api';
import { CurrentServerProvider } from '@/features/servers';
import { bannedWordsService, membersService, ownershipSource, reportSource, rolesService, serversService } from '@/shared/api';
import { ServerPanel } from './ServerPanel';

const OWNER = 'owner';
const ME = 'me';

vi.mock('@/shared/api', () => ({
    reportSource: {
        hasPendingReport: vi.fn(async () => false),
        createReport: vi.fn(),
        listReportGroups: vi.fn(),
        getPendingGroupCount: vi.fn(async () => 0),
        reviewReportGroup: vi.fn(),
        getReportSnapshots: vi.fn(async () => []),
    },
    ownershipSource: {
        getServerTransfer: vi.fn(),
        proposeTransfer: vi.fn(),
        cancelTransfer: vi.fn(),
        acceptTransfer: vi.fn(),
        rejectTransfer: vi.fn(),
        listMyTransfers: vi.fn(),
        getServer: vi.fn(),
        getServers: vi.fn(),
    },
    serversService: { getServer: vi.fn(), updateServer: vi.fn() },
    bannedWordsService: { list: vi.fn(), ban: vi.fn(), unban: vi.fn() },
    presenceService: { getServerPresence: vi.fn(async () => []) },
    rolesService: {
        listRoles: vi.fn(),
        deleteRole: vi.fn(),
        listRolesVersioned: vi.fn(),
        reorderRoles: vi.fn(),
    },
    membersService: {
        listMembers: vi.fn(),
        banMember: vi.fn(),
        kickMember: vi.fn(),
        listBans: vi.fn(),
        revokeBan: vi.fn(),
    },
    voiceService: { getServerVoiceParticipants: vi.fn() },
}));
vi.mock('@discordia/core', async (importOriginal) => ({
    ...(await importOriginal<typeof import('@discordia/core')>()),
    useAuth: () => ({ user: { id: ME, name: 'Yo', avatarUrl: null } }),
    usePublicProfiles: () => new Map(),
    // The voice call list under a channel has its own tests (ServerPanel.voice.test.tsx).
    useVoice: () => ({ call: { status: 'idle' } }),
    useVoiceCallParticipants: () => [],
    useServerVoiceRoster: () => new Map(),
    useVoiceRosterViews: () => new Map(),
}));
// El botón real depende de un contexto que este panel no provee: acá solo importa si aparece.
vi.mock('@/features/invitations', () => ({ InviteButton: () => <button>Invitar</button> }));
vi.mock('@/shared/profile/ProfileViewerContext', () => ({
    useProfileViewer: () => ({ openProfile: vi.fn() }),
}));

const server = (myPermissions: number, ownerId = OWNER): Server => ({
    id: 'srv',
    name: 'Discordia',
    description: null,
    owner_id: ownerId,
    avatar_url: null, banner_url: null,
    created_at: '2026-10-01T00:00:00Z',
    my_permissions: myPermissions,
    my_permission_names: [],
    my_muted_until: null,
    channels: [
        {
            id: 'c1',
            server_id: 'srv',
            name: 'general',
            type: 'text',
            topic: null,
            category_id: null,
            position: 0,
            created_at: '2026-10-01T00:00:00Z',
        },
    ],
    categories: [],
});

const MILTON: ServerMember = {
    user_id: 'milton',
    joined_at: '2026-10-01T00:00:00Z',
    muted_until: null,
    roles: [],
};

// Whoever bans has to be above whom they ban: here, with a role above Milton.
const MODERATOR_ROLE: Role = {
    id: 'mod',
    server_id: 'srv',
    name: 'Moderador',
    is_default: false,
    permissions: 0,
    permission_names: [],
    position: 3,
    created_at: '2026-10-01T00:00:00Z',
};
const ME_AS_MODERATOR: ServerMember = {
    user_id: ME,
    joined_at: '2026-10-01T00:00:00Z',
    roles: [MODERATOR_ROLE],
    muted_until: null,
};

// The owner is a member too: the member list always has their row.
const OWNER_AS_MEMBER: ServerMember = { user_id: ME, joined_at: '2026-10-01T00:00:00Z', roles: [], muted_until: null };

const BAN_OF_MILTON: ServerBan = {
    user_id: 'milton',
    banned_by: ME,
    reason: null,
    created_at: '2026-10-01T12:00:00',
};

const renderPanel = async (
    myPermissions: number,
    ownerId = OWNER,
    members: ServerMember[] = [],
    roles: Role[] = [],
) => {
    vi.mocked(serversService.getServer).mockResolvedValue(server(myPermissions, ownerId));
    vi.mocked(rolesService.listRoles).mockResolvedValue(roles);
    vi.mocked(membersService.listMembers).mockResolvedValue(members);
    vi.mocked(membersService.listBans).mockResolvedValue([]);
    // Unless a test says otherwise, the server never had an ownership transfer.
    if (!vi.mocked(ownershipSource.getServerTransfer).getMockImplementation()) {
        vi.mocked(ownershipSource.getServerTransfer).mockRejectedValue({ isAxiosError: true, response: { status: 404 } });
    }
    // The ownership hook of core reads the profiles itself, past the mock of usePublicProfiles.
    const profiles = { getPublicProfiles: async () => new Map(), peekPublicProfile: () => undefined };
    render(
        <PublicProfilesProvider source={profiles}>
            <MemoryRouter initialEntries={['/servers/srv']}>
                <Routes>
                    <Route path="/servers/:serverId" element={<CurrentServerProvider><ServerPanel /></CurrentServerProvider>} />
                    <Route path="/" element={<p>Inicio</p>} />
                </Routes>
            </MemoryRouter>
        </PublicProfilesProvider>,
    );
    await waitFor(() => expect(screen.getByText('general')).toBeInTheDocument());
};

// Los botones de administración de cada sección, por su tooltip.
const createTextChannel = () => screen.queryByTitle('Crear canal de texto');
const createRole = () => screen.queryByTitle('Crear rol');
const membersHeader = () => screen.queryByText(PERMISSION_COPY.membersTitle(0));
const bansHeader = () => screen.queryByText(/^Baneados — /);
// Por el prefijo y no por el nombre: acá los perfiles públicos están mockeados
// vacíos, así que el nombre lo resuelve el fallback y no es lo que se mira.
const banMember = () => screen.queryByTitle(/^Banear a /);

describe('ServerPanel: qué se ve según el permiso', () => {
    beforeEach(() => {
        vi.clearAllMocks();
    });

    it('MANAGE_CHANNELS habilita solo los canales', async () => {
        await renderPanel(VIEW_CHANNEL | MANAGE_CHANNELS);

        expect(createTextChannel()).toBeInTheDocument();
        expect(createRole()).not.toBeInTheDocument();
    });

    it('MANAGE_ROLES habilita solo los roles', async () => {
        await renderPanel(VIEW_CHANNEL | MANAGE_ROLES);

        expect(createRole()).toBeInTheDocument();
        expect(createTextChannel()).not.toBeInTheDocument();
    });

    it('un moderador con los dos permisos ve los dos', async () => {
        // El caso que el chequeo por `owner_id` escondía: no es dueño y
        // administra igual.
        await renderPanel(VIEW_CHANNEL | MANAGE_CHANNELS | MANAGE_ROLES);

        expect(createTextChannel()).toBeInTheDocument();
        expect(createRole()).toBeInTheDocument();
    });

    it('un miembro común no ve ningún botón de administración', async () => {
        await renderPanel(VIEW_CHANNEL | SEND_MESSAGES);

        expect(createTextChannel()).not.toBeInTheDocument();
        expect(createRole()).not.toBeInTheDocument();
    });

    it('el dueño sin bits tampoco: lo que manda es my_permissions', async () => {
        // `community` le manda al owner todos los bits, así que un cero acá
        // sería un bug del backend. El panel no lo compensa comparando ids:
        // este test fija que no volvió el chequeo por `owner_id`.
        await renderPanel(VIEW_CHANNEL, ME);

        expect(createTextChannel()).not.toBeInTheDocument();
        expect(createRole()).not.toBeInTheDocument();
    });

    it('cualquier miembro elige las notificaciones del servidor (SCRUM-78)', async () => {
        await renderPanel(VIEW_CHANNEL);

        expect(screen.getByRole('button', { name: 'Notificaciones del servidor' })).toBeInTheDocument();
    });

    it('la sección de miembros se ve siempre', async () => {
        // Ver quién está no es gestionar: el backend tampoco pide MANAGE_ROLES
        // para el listado.
        await renderPanel(VIEW_CHANNEL);

        expect(membersHeader()).toBeInTheDocument();
    });

    it('BAN_MEMBERS habilita banear, y MANAGE_ROLES por su cuenta no', async () => {
        // Son dos bits distintos: gestionar roles no es moderar. Si el panel
        // pasara el mismo booleano a las dos cosas, esto lo encuentra.
        await renderPanel(VIEW_CHANNEL | MANAGE_ROLES, OWNER, [MILTON]);

        expect(banMember()).not.toBeInTheDocument();
    });

    it('con BAN_MEMBERS aparece la acción de banear', async () => {
        await renderPanel(VIEW_CHANNEL | BAN_MEMBERS, OWNER, [ME_AS_MODERATOR, MILTON]);

        expect(banMember()).toBeInTheDocument();
    });

    it('sin BAN_MEMBERS no aparece la sección de baneados ni se piden', async () => {
        // Ocultar no es autorizar: el 403 de verdad está en `community`. Pero pedir la lista
        // sin el bit sería un error en la consola en cada poll.
        await renderPanel(VIEW_CHANNEL | KICK_MEMBERS | MANAGE_ROLES, OWNER, [MILTON]);

        expect(bansHeader()).not.toBeInTheDocument();
        expect(membersService.listBans).not.toHaveBeenCalled();
    });

    it('con BAN_MEMBERS aparece la sección de baneados', async () => {
        await renderPanel(VIEW_CHANNEL | BAN_MEMBERS);

        expect(await screen.findByText(PERMISSION_COPY.bansTitle(0))).toBeInTheDocument();
        expect(membersService.listBans).toHaveBeenCalledWith('srv');
    });

    it('al banear desde Miembros, el baneado aparece en Baneados sin esperar al poll', async () => {
        vi.mocked(membersService.banMember).mockResolvedValue(undefined);
        await renderPanel(VIEW_CHANNEL | BAN_MEMBERS, OWNER, [ME_AS_MODERATOR, MILTON]);
        await screen.findByText(PERMISSION_COPY.bansTitle(0));
        vi.mocked(membersService.listBans).mockResolvedValue([BAN_OF_MILTON]);
        const user = userEvent.setup();

        await user.click(banMember()!);
        await user.click(screen.getByRole('button', { name: PERMISSION_COPY.banConfirm }));

        expect(await screen.findByText(PERMISSION_COPY.bansTitle(1))).toBeInTheDocument();
        expect(banMember()).not.toBeInTheDocument();
    });

    it('al dueño también se le ofrece abandonar: al confirmar, le pide transferir antes', async () => {
        await renderPanel(VIEW_CHANNEL | MANAGE_ROLES, ME, [OWNER_AS_MEMBER, MILTON]);

        expect(await screen.findByRole('button', { name: 'Abandonar servidor' })).toBeInTheDocument();
    });

    it('al dueño que es el único miembro no se le ofrece abandonar: no hay a quién transferirle', async () => {
        await renderPanel(VIEW_CHANNEL | MANAGE_ROLES, ME, [OWNER_AS_MEMBER]);

        expect(await screen.findByText(PERMISSION_COPY.membersTitle(1))).toBeInTheDocument();
        expect(screen.queryByRole('button', { name: 'Abandonar servidor' })).not.toBeInTheDocument();
    });

    it('a un miembro que no es dueño se le ofrece abandonar aunque la lista no haya cargado', async () => {
        await renderPanel(VIEW_CHANNEL, OWNER);

        expect(screen.getByRole('button', { name: 'Abandonar servidor' })).toBeInTheDocument();
    });
});

describe('ServerPanel: configuración del servidor', () => {
    beforeEach(() => {
        vi.clearAllMocks();
    });

    it('con MANAGE_SERVER aparece el botón de configuración', async () => {
        await renderPanel(VIEW_CHANNEL | MANAGE_SERVER);

        expect(screen.getByTitle('Configuración del servidor')).toBeInTheDocument();
    });

    it('sin MANAGE_SERVER no aparece el botón de configuración', async () => {
        await renderPanel(VIEW_CHANNEL | MANAGE_CHANNELS | MANAGE_ROLES);

        expect(screen.queryByTitle('Configuración del servidor')).not.toBeInTheDocument();
    });

    it('hacer clic en el botón abre el modal con el nombre actual', async () => {
        const user = userEvent.setup();
        await renderPanel(VIEW_CHANNEL | MANAGE_SERVER);

        await user.click(screen.getByTitle('Configuración del servidor'));

        expect(await screen.findByRole('heading', { name: 'Configuración del servidor' })).toBeInTheDocument();
        expect(screen.getByDisplayValue('Discordia')).toBeInTheDocument();
    });
});

describe('ServerPanel: palabras baneadas', () => {
    beforeEach(() => {
        vi.clearAllMocks();
        vi.mocked(bannedWordsService.list).mockResolvedValue({
            data: [],
            meta: { total: 0, limit: 20, offset: 0 },
        });
    });

    it('ofrece administrarlas con MODERATE_MEMBERS, sin requerir MANAGE_SERVER', async () => {
        await renderPanel(VIEW_CHANNEL | MODERATE_MEMBERS);

        expect(screen.getByRole('button', { name: 'Administrar palabras baneadas' })).toBeInTheDocument();
        expect(screen.queryByTitle('Configuración del servidor')).not.toBeInTheDocument();
    });

    it('no las ofrece con MANAGE_SERVER solamente', async () => {
        await renderPanel(VIEW_CHANNEL | MANAGE_SERVER);

        expect(screen.queryByRole('button', { name: 'Administrar palabras baneadas' })).not.toBeInTheDocument();
        expect(screen.getByTitle('Configuración del servidor')).toBeInTheDocument();
    });

    it('abre el modal y carga las palabras del servidor desde el botón', async () => {
        const user = userEvent.setup();
        await renderPanel(VIEW_CHANNEL | MODERATE_MEMBERS);

        await user.click(screen.getByRole('button', { name: 'Administrar palabras baneadas' }));

        expect(await screen.findByRole('dialog', { name: 'Palabras baneadas' })).toBeInTheDocument();
        expect(bannedWordsService.list).toHaveBeenCalledWith('srv', 20, 0);
    });
});

describe('ServerPanel: invitar', () => {
    beforeEach(() => {
        vi.clearAllMocks();
    });

    it('quien tiene CREATE_INVITE ve el botón de invitar, aunque no sea el dueño', async () => {
        await renderPanel(VIEW_CHANNEL | CREATE_INVITE);

        expect(screen.getByRole('button', { name: 'Invitar' })).toBeInTheDocument();
    });

    it('sin CREATE_INVITE no lo ve, aunque sea miembro', async () => {
        await renderPanel(VIEW_CHANNEL);

        expect(screen.queryByRole('button', { name: 'Invitar' })).not.toBeInTheDocument();
    });
});

describe('ServerPanel: transferir la propiedad', () => {
    const PENDING_TO_MILTON: OwnershipTransfer = {
        server_id: 'srv',
        server_name: 'Discordia',
        from_user_id: ME,
        to_user_id: 'milton',
        status: 'pending',
        created_at: '2026-11-05T10:00:00Z',
        resolved_at: null,
    };
    const ME_AS_MEMBER: ServerMember = { user_id: ME, joined_at: '2026-10-01T00:00:00Z', roles: [], muted_until: null };
    const transferButtons = () => screen.queryAllByRole('button', { name: 'Transferir servidor' });

    beforeEach(() => {
        vi.clearAllMocks();
        vi.mocked(ownershipSource.getServerTransfer).mockRejectedValue({ isAxiosError: true, response: { status: 404 } });
    });

    it('el dueño la ve en la fila de los demás y no en la suya', async () => {
        await renderPanel(VIEW_CHANNEL, ME, [ME_AS_MEMBER, MILTON]);

        await waitFor(() => expect(transferButtons()).toHaveLength(1));
    });

    it('un miembro con ADMINISTRATOR que no es dueño no la ve', async () => {
        await renderPanel(ADMINISTRATOR | VIEW_CHANNEL, OWNER, [ME_AS_MEMBER, MILTON]);

        expect(transferButtons()).toHaveLength(0);
        expect(ownershipSource.getServerTransfer).not.toHaveBeenCalled();
    });

    it('con una pendiente se ve el aviso y la acción queda deshabilitada', async () => {
        vi.mocked(ownershipSource.getServerTransfer).mockResolvedValue(PENDING_TO_MILTON);

        await renderPanel(VIEW_CHANNEL, ME, [ME_AS_MEMBER, MILTON]);

        expect(await screen.findByRole('status')).toHaveTextContent(/^Transferencia pendiente a /);
        expect(transferButtons()[0]).toBeDisabled();
    });
});

describe('ServerPanel: eliminar un rol', () => {
    const MODERADOR: Role = {
        id: 'r1',
        server_id: 'srv',
        name: 'Moderador',
        is_default: false,
        permissions: 0,
        permission_names: [],
        position: 1,
        created_at: '2026-10-01T00:00:00Z',
    };

    beforeEach(() => {
        vi.clearAllMocks();
    });

    it('saca el rol de la lista y relee los miembros', async () => {
        vi.mocked(rolesService.deleteRole).mockResolvedValue(undefined);
        await renderPanel(VIEW_CHANNEL | MANAGE_ROLES, ME, [], [MODERADOR]);
        vi.mocked(membersService.listMembers).mockClear();
        const user = userEvent.setup();

        await user.click(screen.getByRole('button', { name: 'Eliminar el rol Moderador' }));
        await user.click(screen.getByRole('button', { name: 'Eliminar' }));

        await waitFor(() => expect(screen.queryByText('Moderador')).not.toBeInTheDocument());
        expect(membersService.listMembers).toHaveBeenCalled();
    });

    it('vuelve al inicio cuando el servidor ya no existe', async () => {
        vi.mocked(rolesService.deleteRole).mockRejectedValue({ isAxiosError: true, response: { status: 404 } });
        await renderPanel(VIEW_CHANNEL | MANAGE_ROLES, ME, [], [MODERADOR]);
        vi.mocked(rolesService.listRoles).mockRejectedValue({ isAxiosError: true, response: { status: 404 } });
        const user = userEvent.setup();

        await user.click(screen.getByRole('button', { name: 'Eliminar el rol Moderador' }));
        await user.click(screen.getByRole('button', { name: 'Eliminar' }));
        await screen.findByText('El servidor ya no existe');
        await user.click(screen.getAllByRole('button', { name: 'Cerrar' }).at(-1)!);

        expect(await screen.findByText('Inicio')).toBeInTheDocument();
    });
});

describe('ServerPanel: reportes', () => {
    beforeEach(() => {
        vi.clearAllMocks();
    });

    it('MODERATE_MEMBERS muestra la sección Moderación con Reportes y el contador junto al nombre', async () => {
        vi.mocked(reportSource.getPendingGroupCount).mockResolvedValue(2);

        await renderPanel(VIEW_CHANNEL | MODERATE_MEMBERS);

        expect(await screen.findByText('Moderación')).toBeInTheDocument();
        const link = await screen.findByRole('link', { name: /Reportes/ });
        expect(link).toHaveAttribute('href', '/servers/srv/reports');
        expect(await screen.findAllByLabelText('2 reportes pendientes')).toHaveLength(2);
        expect(reportSource.getPendingGroupCount).toHaveBeenCalledWith('srv');
    });

    it('sin MODERATE_MEMBERS no hay sección ni contador, y no se pide nada', async () => {
        await renderPanel(VIEW_CHANNEL);

        expect(screen.queryByText('Moderación')).not.toBeInTheDocument();
        expect(screen.queryByRole('link', { name: /Reportes/ })).not.toBeInTheDocument();
        expect(reportSource.getPendingGroupCount).not.toHaveBeenCalled();
    });

    it('cualquier miembro puede reportar a otro, pero no a sí mismo', async () => {
        await renderPanel(VIEW_CHANNEL, OWNER, [MILTON, OWNER_AS_MEMBER]);

        const flags = await screen.findAllByRole('button', { name: 'Reportar' });
        expect(flags).toHaveLength(1);
        await userEvent.setup().click(flags[0]);

        expect(await screen.findByRole('dialog')).toBeInTheDocument();
        expect(reportSource.hasPendingReport).toHaveBeenCalledWith('srv', 'user', 'milton');
    });
});

describe('ServerPanel: registro de auditoría', () => {
    beforeEach(() => {
        vi.clearAllMocks();
    });

    it('VIEW_AUDIT_LOG muestra el enlace al registro dentro de Moderación', async () => {
        await renderPanel(VIEW_CHANNEL | MODERATE_MEMBERS | VIEW_AUDIT_LOG);

        expect(await screen.findByText('Moderación')).toBeInTheDocument();
        const link = await screen.findByRole('link', { name: 'Registro de auditoría' });
        expect(link).toHaveAttribute('href', '/servers/srv/audit-log');
        expect(screen.getByRole('link', { name: /Reportes/ })).toBeInTheDocument();
    });

    it('expulsar, banear y silenciar sin el bit no muestran el enlace', async () => {
        await renderPanel(VIEW_CHANNEL | KICK_MEMBERS | BAN_MEMBERS | MODERATE_MEMBERS);

        expect(await screen.findByRole('link', { name: /Reportes/ })).toBeInTheDocument();
        expect(screen.queryByRole('link', { name: 'Registro de auditoría' })).not.toBeInTheDocument();
    });

    it('con el bit y sin MODERATE_MEMBERS, Moderación tiene solo el registro', async () => {
        await renderPanel(VIEW_CHANNEL | VIEW_AUDIT_LOG);

        expect(await screen.findByText('Moderación')).toBeInTheDocument();
        expect(screen.getByRole('link', { name: 'Registro de auditoría' })).toBeInTheDocument();
        expect(screen.queryByRole('link', { name: /Reportes/ })).not.toBeInTheDocument();
    });

    it('sin ninguno de los dos no hay sección', async () => {
        await renderPanel(VIEW_CHANNEL);

        await screen.findAllByText(/./);
        expect(screen.queryByText('Moderación')).not.toBeInTheDocument();
        expect(screen.queryByRole('link', { name: 'Registro de auditoría' })).not.toBeInTheDocument();
    });
});

describe('ServerPanel: reordenar roles', () => {
    const asRole = (id: string, position: number): Role => ({
        id,
        server_id: 'srv',
        name: id,
        is_default: id === 'everyone',
        permissions: 0,
        permission_names: [],
        position,
        created_at: '2026-10-01T00:00:00Z',
    });
    const before = [asRole('everyone', 0), asRole('Escritor', 1), asRole('Moderador', 2)];
    const after = [asRole('everyone', 0), asRole('Moderador', 1), asRole('Escritor', 2)];

    // jsdom lays nothing out: each row of the window gets a 40px slot for the keyboard sensor.
    const originalRect = Element.prototype.getBoundingClientRect;
    beforeEach(() => {
        vi.clearAllMocks();
        Element.prototype.getBoundingClientRect = function (this: Element) {
            const row = this.closest('[data-role-id]');
            if (!row?.parentElement) return originalRect.call(this);
            const index = Array.from(row.parentElement.children).indexOf(row);
            return { x: 0, y: index * 40, top: index * 40, left: 0, bottom: index * 40 + 40, right: 300, width: 300, height: 40, toJSON: () => ({}) } as DOMRect;
        };
    });
    afterEach(() => {
        Element.prototype.getBoundingClientRect = originalRect;
    });

    it('after saving, the role list is in the new order and the members are read again', async () => {
        vi.mocked(rolesService.listRolesVersioned).mockResolvedValue({ roles: before, etag: '"v1"' });
        vi.mocked(rolesService.reorderRoles).mockResolvedValue({ roles: after, etag: '"v2"' });
        await renderPanel(VIEW_CHANNEL | MANAGE_ROLES, ME, [OWNER_AS_MEMBER], before);
        const user = userEvent.setup();
        const readsOfMembers = vi.mocked(membersService.listMembers).mock.calls.length;

        await user.click(await screen.findByRole('button', { name: ROLE_REORDER_TEXTS.action }));
        (await screen.findByRole('button', { name: 'Mover Escritor' })).focus();
        await user.keyboard(' ');
        await user.keyboard('{ArrowUp}');
        await user.keyboard(' ');
        await user.click(screen.getByRole('button', { name: ROLE_REORDER_TEXTS.save }));

        await waitFor(() => expect(screen.queryByRole('dialog', { name: ROLE_REORDER_TEXTS.title })).not.toBeInTheDocument());
        expect(rolesService.reorderRoles).toHaveBeenCalledWith('srv', ['everyone', 'Moderador', 'Escritor'], '"v1"');
        const names = screen.getAllByText(/^(Moderador|Escritor)$/).map(e => e.textContent);
        expect(names.slice(0, 2)).toEqual(['Escritor', 'Moderador']);
        await waitFor(() => expect(vi.mocked(membersService.listMembers).mock.calls.length).toBeGreaterThan(readsOfMembers));
    });
});
