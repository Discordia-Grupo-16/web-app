import { render, screen, userEvent, waitFor } from '@testing-library/react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import type { OwnershipTransfer, Server, ServerMember } from '@discordia/api';
import {
  ADMINISTRATOR,
  BAN_MEMBERS,
  CREATE_INVITE,
  KICK_MEMBERS,
  MANAGE_SERVER,
  MODERATE_MEMBERS,
  PERMISSION_COPY,
  PublicProfilesProvider,
  VIEW_AUDIT_LOG,
  VIEW_CHANNEL,
} from '@discordia/core';
import { bannedWordsService, membersService, ownershipSource, reportSource, presenceService, serversService } from '@/shared/api';
import ServerScreen from '@/app/(app)/server/[serverId]/index';

const ME = 'me';
// Stable, like the real ones: the screen lists them as effect dependencies.
const mockNavigation = { setOptions: jest.fn() };
const mockRouter = { back: jest.fn(), push: jest.fn() };

jest.mock('expo-router', () => ({
  useLocalSearchParams: () => ({ serverId: 'srv' }),
  useNavigation: () => mockNavigation,
  useRouter: () => mockRouter,
  // useLiveRefresh follows the focus with it; this screen is never unfocused here.
  useFocusEffect: () => undefined,
}));
jest.mock('@/shared/hooks/useFocusedPolling', () => ({ useFocusedPolling: () => undefined }));
jest.mock('@/shared/api', () => ({
  serversService: { getServer: jest.fn(), leaveServer: jest.fn() },
  bannedWordsService: { list: jest.fn(), ban: jest.fn(), unban: jest.fn() },
  membersService: { listMembers: jest.fn(), listBans: jest.fn(), kickMember: jest.fn(), banMember: jest.fn() },
  ownershipSource: {
    getServerTransfer: jest.fn(),
    proposeTransfer: jest.fn(),
    cancelTransfer: jest.fn(),
    acceptTransfer: jest.fn(),
    rejectTransfer: jest.fn(),
    listMyTransfers: jest.fn(),
    getServer: jest.fn(),
    getServers: jest.fn(),
  },
  voiceService: { getServerVoiceParticipants: jest.fn() },
  reportSource: {
    hasPendingReport: jest.fn(async () => false),
    createReport: jest.fn(),
    listReportGroups: jest.fn(),
    getPendingGroupCount: jest.fn(async () => 0),
    reviewReportGroup: jest.fn(),
    getReportSnapshots: jest.fn(),
  },
  presenceService: { getServerPresence: jest.fn() },
}));
jest.mock('@discordia/core', () => ({
  ...jest.requireActual('@discordia/core'),
  useAuth: () => ({ user: { id: ME, name: 'Yo', avatarUrl: null } }),
  useVoice: () => ({ call: { status: 'idle' } }),
  useVoiceCallParticipants: () => [],
  // The voice roster under the channels has its own tests (serverScreenVoice.test.tsx).
  useServerVoiceRoster: () => new Map(),
  useVoiceRosterViews: () => new Map(),
}));
// The other sections have their own tests: here only the members, the transfer and the leave matter.
jest.mock('@/features/channels', () => ({ ChannelSection: () => null }));
jest.mock('@/features/roles', () => ({
  RolesSection: () => null,
  useRoles: () => ({ roles: [], loading: false, addRole: jest.fn(), updateRole: jest.fn() }),
}));
jest.mock('@/features/invitations', () => {
  const { Text } = jest.requireActual('react-native');
  return {
    InvitationsSection: ({ canManage }: { canManage: boolean }) => (canManage ? <Text>Gestionar invitaciones</Text> : null),
  };
});
jest.mock('@/features/voice', () => ({ VoiceParticipantList: () => null }));

const metrics = { frame: { x: 0, y: 0, width: 390, height: 844 }, insets: { top: 0, left: 0, right: 0, bottom: 0 } };

const server = (myPermissions: number, ownerId: string): Server => ({
  id: 'srv',
  name: 'Discordia',
  description: null,
  owner_id: ownerId,
  avatar_url: null,
  banner_url: null,
  created_at: '2026-10-01T00:00:00Z',
  my_permissions: myPermissions,
  my_permission_names: [],
  my_muted_until: null,
  channels: [],
  categories: [],
});

const member = (userId: string): ServerMember => ({ user_id: userId, joined_at: '2026-10-01T00:00:00Z', roles: [], muted_until: null });

const PENDING_TO_MILTON: OwnershipTransfer = {
  server_id: 'srv',
  server_name: 'Discordia',
  from_user_id: ME,
  to_user_id: 'milton',
  status: 'pending',
  created_at: '2026-11-05T10:00:00Z',
  resolved_at: null,
};

const profiles = {
  getPublicProfiles: async (ids: string[]) =>
    new Map(ids.map((id) => [id, { id, name: id === 'milton' ? 'Milton' : 'Yo', avatarUrl: null, bio: null }] as const)),
  peekPublicProfile: () => undefined,
};

const renderScreen = async (
  myPermissions: number,
  ownerId: string,
  members: ServerMember[] = [member(ME), member('milton')],
) => {
  jest.mocked(serversService.getServer).mockResolvedValue(server(myPermissions, ownerId));
  jest.mocked(membersService.listMembers).mockResolvedValue(members);
  jest.mocked(membersService.listBans).mockResolvedValue([]);
  await render(
    <SafeAreaProvider initialMetrics={metrics}>
      <PublicProfilesProvider source={profiles}>
        <ServerScreen />
      </PublicProfilesProvider>
    </SafeAreaProvider>,
  );
  await waitFor(() => expect(screen.getByText(PERMISSION_COPY.membersTitle(members.length))).toBeOnTheScreen());
};

const transferButtons = () => screen.queryAllByLabelText('Transferir servidor');

describe('la pantalla del servidor: transferir la propiedad (SCRUM-35, Transferir propiedad del servidor)', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    jest.mocked(ownershipSource.getServerTransfer).mockRejectedValue({ isAxiosError: true, response: { status: 404 } });
    jest.mocked(presenceService.getServerPresence).mockResolvedValue([]);
  });

  it('el dueño la ve en la fila de los demás y no en la suya', async () => {
    await renderScreen(VIEW_CHANNEL, ME);

    await waitFor(() => expect(transferButtons()).toHaveLength(1));
  });

  it('un miembro con ADMINISTRATOR que no es dueño no la ve', async () => {
    await renderScreen(ADMINISTRATOR | VIEW_CHANNEL, 'owner');

    expect(transferButtons()).toHaveLength(0);
    expect(ownershipSource.getServerTransfer).not.toHaveBeenCalled();
  });

  it('con una pendiente se ve el aviso y la acción queda deshabilitada', async () => {
    jest.mocked(ownershipSource.getServerTransfer).mockResolvedValue(PENDING_TO_MILTON);

    await renderScreen(VIEW_CHANNEL, ME);

    expect(await screen.findByText('Transferencia pendiente a Milton')).toBeOnTheScreen();
    await waitFor(() => expect(transferButtons()[0]).toBeDisabled());
  });

  it('al dueño también se le ofrece abandonar', async () => {
    await renderScreen(VIEW_CHANNEL, ME);

    expect(screen.getByText('Abandonar servidor')).toBeOnTheScreen();
  });

  it('al dueño que es el único miembro no se le ofrece abandonar: no hay a quién transferirle', async () => {
    await renderScreen(VIEW_CHANNEL, ME, [member(ME)]);

    expect(screen.queryByText('Abandonar servidor')).not.toBeOnTheScreen();
  });

  it('a un miembro que no es dueño se le ofrece abandonar', async () => {
    await renderScreen(VIEW_CHANNEL, 'owner', [member('owner'), member(ME)]);

    expect(screen.getByText('Abandonar servidor')).toBeOnTheScreen();
  });

  it('cualquier miembro elige las notificaciones del servidor (SCRUM-78)', async () => {
    await renderScreen(VIEW_CHANNEL, 'owner', [member('owner'), member(ME)]);

    expect(screen.getByLabelText('Notificaciones del servidor')).toBeOnTheScreen();
  });
});

describe('la pantalla del servidor: invitar (Generar invitación)', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    jest.mocked(ownershipSource.getServerTransfer).mockRejectedValue({ isAxiosError: true, response: { status: 404 } });
  });

  it('quien tiene CREATE_INVITE gestiona las invitaciones, aunque no sea el dueño', async () => {
    await renderScreen(VIEW_CHANNEL | CREATE_INVITE, 'owner');

    expect(screen.getByText('Gestionar invitaciones')).toBeOnTheScreen();
  });

  it('sin CREATE_INVITE no se le ofrece, aunque sea miembro', async () => {
    await renderScreen(VIEW_CHANNEL, 'owner');

    expect(screen.queryByText('Gestionar invitaciones')).not.toBeOnTheScreen();
  });
});

describe('la pantalla del servidor: reportes (Reportar mensaje o usuario)', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    jest.mocked(ownershipSource.getServerTransfer).mockRejectedValue({ isAxiosError: true, response: { status: 404 } });
  });

  it('cualquier miembro puede reportar a otro, pero no a sí mismo', async () => {
    await renderScreen(VIEW_CHANNEL, 'owner');

    const flags = screen.getAllByLabelText('Reportar');
    expect(flags).toHaveLength(1);
    await userEvent.setup().press(flags[0]);

    expect(await screen.findByText(/Reportar a /)).toBeOnTheScreen();
    expect(reportSource.hasPendingReport).toHaveBeenCalledWith('srv', 'user', 'milton');
  });

  it('con MODERATE_MEMBERS aparece la sección de reportes con el contador', async () => {
    jest.mocked(reportSource.getPendingGroupCount).mockResolvedValue(2);

    await renderScreen(VIEW_CHANNEL | MODERATE_MEMBERS, 'owner');

    expect(await screen.findByText('Moderación')).toBeOnTheScreen();
    const section = await screen.findByLabelText('Reportes, 2 reportes pendientes');
    await userEvent.setup().press(section);
    expect(mockRouter.push).toHaveBeenCalledWith({ pathname: '/server/[serverId]/reports', params: { serverId: 'srv' } });
  });

  it('sin MODERATE_MEMBERS no hay sección ni se pide el contador', async () => {
    await renderScreen(VIEW_CHANNEL, 'owner');

    expect(screen.queryByText('Moderación')).toBeNull();
    expect(screen.queryByLabelText(/^Reportes/)).toBeNull();
    expect(reportSource.getPendingGroupCount).not.toHaveBeenCalled();
   });
});
describe('la pantalla del servidor: palabras baneadas', () => {
    beforeEach(() => {
    jest.clearAllMocks();
    jest.mocked(ownershipSource.getServerTransfer).mockRejectedValue({ isAxiosError: true, response: { status: 404 } });
  });
  it('ofrece gestionarlas a quien tiene MODERATE_MEMBERS sin requerir MANAGE_SERVER', async () => {
    await renderScreen(VIEW_CHANNEL | MODERATE_MEMBERS, 'owner');

    expect(screen.getByLabelText('Administrar palabras baneadas')).toBeOnTheScreen();
    expect(screen.queryByLabelText('Configuración del servidor')).not.toBeOnTheScreen();
  });

  it('no ofrece gestionarlas con MANAGE_SERVER solamente', async () => {
    await renderScreen(VIEW_CHANNEL | MANAGE_SERVER, 'owner');

    expect(screen.queryByLabelText('Administrar palabras baneadas')).not.toBeOnTheScreen();
    expect(screen.getByLabelText('Configuración del servidor')).toBeOnTheScreen();
    expect(bannedWordsService.list).not.toHaveBeenCalled();
  });

  it('no ofrece gestionarlas sin MODERATE_MEMBERS', async () => {
    await renderScreen(VIEW_CHANNEL, 'owner');

    expect(screen.queryByLabelText('Administrar palabras baneadas')).not.toBeOnTheScreen();
    expect(bannedWordsService.list).not.toHaveBeenCalled();
  });
});
describe('la pantalla del servidor: estado de actividad de los miembros (SCRUM-27, SCRUM-157)', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    jest.mocked(ownershipSource.getServerTransfer).mockRejectedValue({ isAxiosError: true, response: { status: 404 } });
  });

  it('pide el estado del servidor y lo dibuja en cada fila', async () => {
    jest.mocked(presenceService.getServerPresence).mockResolvedValue([
      { userId: 'milton', status: 'idle', updatedAt: '2026-12-01T12:00:00Z' },
      { userId: ME, status: 'online', updatedAt: '2026-12-01T12:00:00Z' },
    ]);

    await renderScreen(VIEW_CHANNEL, ME);

    expect(await screen.findByLabelText('Ausente')).toBeOnTheScreen();
    expect(screen.getByLabelText('En línea')).toBeOnTheScreen();
    expect(presenceService.getServerPresence).toHaveBeenCalledWith('srv');
  });

  it('un miembro que no figura en el estado se ve desconectado', async () => {
    jest.mocked(presenceService.getServerPresence).mockResolvedValue([
      { userId: ME, status: 'online', updatedAt: '2026-12-01T12:00:00Z' },
    ]);

    await renderScreen(VIEW_CHANNEL, ME);

    expect(await screen.findByLabelText('Desconectado')).toBeOnTheScreen();
  });

  it('mientras el estado no llega no dibuja ningún punto', async () => {
    jest.mocked(presenceService.getServerPresence).mockReturnValue(new Promise(() => undefined));

    await renderScreen(VIEW_CHANNEL, ME);

    expect(screen.queryByLabelText('Desconectado')).not.toBeOnTheScreen();
    expect(screen.queryByLabelText('En línea')).not.toBeOnTheScreen();
  });

  it('con VIEW_AUDIT_LOG la fila del registro abre su pantalla', async () => {
    await renderScreen(VIEW_CHANNEL | MODERATE_MEMBERS | VIEW_AUDIT_LOG, 'owner');

    const row = await screen.findByLabelText('Registro de auditoría');
    await userEvent.setup().press(row);
    expect(mockRouter.push).toHaveBeenCalledWith({ pathname: '/server/[serverId]/audit-log', params: { serverId: 'srv' } });
  });

  it('expulsar, banear y silenciar sin el bit no muestran la fila', async () => {
    await renderScreen(VIEW_CHANNEL | KICK_MEMBERS | BAN_MEMBERS | MODERATE_MEMBERS, 'owner');

    expect(await screen.findByText('Moderación')).toBeOnTheScreen();
    expect(screen.queryByLabelText('Registro de auditoría')).toBeNull();
  });

  it('con el bit y sin MODERATE_MEMBERS, Moderación tiene solo el registro', async () => {
    await renderScreen(VIEW_CHANNEL | VIEW_AUDIT_LOG, 'owner');

    expect(await screen.findByText('Moderación')).toBeOnTheScreen();
    expect(screen.getByLabelText('Registro de auditoría')).toBeOnTheScreen();
    expect(screen.queryByLabelText(/^Reportes/)).toBeNull();
  });
});
