import { render, screen, userEvent } from '@testing-library/react-native';
import type { Server } from '@discordia/api';
import {
  NotificationSettingsContext,
  UnreadContext,
  type ChannelUnreadEntry,
  type NotificationSettingsContextValue,
  type UnreadState,
} from '@discordia/core';
import { serversService } from '@/shared/api';
import { ServersScreen } from './ServersScreen';

jest.mock('@/shared/api', () => ({ serversService: { getServers: jest.fn(), createServer: jest.fn() } }));
jest.mock('expo-router', () => ({ useRouter: () => ({ push: jest.fn() }) }));
jest.mock('@/shared/hooks/useLiveRefresh', () => ({ useLiveRefresh: () => undefined }));

const server = (id: string, name: string): Server => ({
  id,
  name,
  description: null,
  owner_id: 'owner',
  avatar_url: null,
  banner_url: null,
  created_at: '2026-10-01T00:00:00Z',
  my_permissions: 0,
  my_permission_names: [],
  my_muted_until: null,
  channels: [],
  categories: [],
});

const entry = (serverId: string, overrides: Partial<ChannelUnreadEntry> = {}): ChannelUnreadEntry => ({
  serverId,
  lastMessageId: 'm2',
  lastMessageAt: '2026-11-02T12:02:00Z',
  lastReadMessageId: null,
  lastReadAt: null,
  unread: true,
  mentionCount: 0,
  notificationLevel: 'mentions',
  ...overrides,
});

const markAllRead = jest.fn();

const NO_SETTINGS: NotificationSettingsContextValue = {
  state: { byScope: {}, sinceLoad: {} },
  pending: {},
  setServer: jest.fn(),
  setChannel: jest.fn(),
  resetServer: jest.fn(),
  resetChannel: jest.fn(),
};

const renderScreen = async (state: UnreadState, settings = NO_SETTINGS) => {
  await render(
    <UnreadContext.Provider value={{ state, setActiveChannel: jest.fn(), markAllRead }}>
      <NotificationSettingsContext.Provider value={settings}>
        <ServersScreen />
      </NotificationSettingsContext.Provider>
    </UnreadContext.Provider>,
  );
  await screen.findByText(/Alfa/);
};

describe('ServersScreen unread marks', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    markAllRead.mockResolvedValue(undefined);
    jest.mocked(serversService.getServers).mockResolvedValue([server('s1', 'Alfa'), server('s2', 'Beta')]);
  });

  it('with the level all and no mentions, the highlight is the red dot (SCRUM-78)', async () => {
    await renderScreen({ byChannel: { a: entry('s2', { notificationLevel: 'all' }) } });

    expect(screen.getByLabelText('Mensajes nuevos en el servidor Beta')).toBeTruthy();
  });

  it('a muted server shows the crossed bell and keeps the dot of its news, without a count (SCRUM-77)', async () => {
    const muted: NotificationSettingsContextValue = {
      ...NO_SETTINGS,
      state: {
        byScope: {
          'server:s2': { scopeType: 'server', scopeId: 's2', serverId: 's2', level: null, muted: true, updatedAt: '2026-11-29T12:00:00Z' },
        },
        sinceLoad: {},
      },
    };
    await renderScreen({ byChannel: { a: entry('s2', { mentionCount: 3, notificationLevel: 'none' }) } }, muted);

    expect(screen.getByLabelText('El servidor Beta está silenciado')).toBeTruthy();
    expect(screen.getByLabelText('Mensajes sin leer en el servidor Beta')).toBeTruthy();
    expect(screen.queryByLabelText(/menciones sin leer/)).toBeNull();
    expect(screen.queryByLabelText('El servidor Alfa está silenciado')).toBeNull();
  });

  it('marks the server whenever any of its channels is unread (CA2 de SCRUM-75)', async () => {
    await renderScreen({ byChannel: { a: entry('s2', { unread: false }), b: entry('s2') } });

    expect(screen.getByLabelText('Mensajes sin leer en el servidor Beta')).toBeTruthy();
    expect(screen.queryByLabelText(/servidor Alfa/)).toBeNull();
  });

  it('does not mark a server whose channels are all read', async () => {
    await renderScreen({ byChannel: { a: entry('s1', { unread: false }) } });

    expect(screen.queryByLabelText(/sin leer/)).toBeNull();
  });

  it('marks everything as read from the header (CA2 de SCRUM-76)', async () => {
    const user = userEvent.setup();
    await renderScreen({ byChannel: { a: entry('s1') } });

    await user.press(screen.getByLabelText('Marcar todo como leído'));

    expect(markAllRead).toHaveBeenCalledTimes(1);
  });

  it('disables the action when nothing is unread', async () => {
    const user = userEvent.setup();
    await renderScreen({ byChannel: { a: entry('s1', { unread: false }) } });

    await user.press(screen.getByLabelText('Marcar todo como leído'));

    expect(markAllRead).not.toHaveBeenCalled();
  });

  it('survives a failed mark-all without crashing', async () => {
    markAllRead.mockRejectedValue(new Error('boom'));
    const error = jest.spyOn(console, 'error').mockImplementation(() => undefined);
    const user = userEvent.setup();
    await renderScreen({ byChannel: { a: entry('s1') } });

    await user.press(screen.getByLabelText('Marcar todo como leído'));

    expect(markAllRead).toHaveBeenCalled();
    error.mockRestore();
  });
});
