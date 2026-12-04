import { render, screen, waitFor } from '@testing-library/react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import type { OwnershipTransfer, Server, ServerMember } from '@discordia/api';
import { ADMINISTRATOR, CREATE_INVITE, MANAGE_SERVER, MODERATE_MEMBERS, PERMISSION_COPY, PublicProfilesProvider, VIEW_CHANNEL } from '@discordia/core';
import { bannedWordsService, membersService, ownershipSource, presenceService, serversService } from '@/shared/api';
import ServerScreen from '@/app/(app)/server/[serverId]/index';

const ME = 'me';
// Stable, like the real ones: the screen lists them as effect dependencies.
const mockNavigation = { setOptions: jest.fn() };
const mockRouter = { back: jest.fn() };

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
});
