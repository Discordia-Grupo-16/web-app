import { render, screen } from '@testing-library/react-native';
import type { ReactElement } from 'react';
import type { Channel, NotificationSetting } from '@discordia/api';
import {
  NotificationSettingsContext,
  UnreadContext,
  type ChannelUnreadEntry,
  type NotificationSettingsContextValue,
  type UnreadState,
} from '@discordia/core';
import { ChannelItem } from './ChannelItem';

const channel: Channel = {
  id: 'c1',
  server_id: 'srv',
  name: 'general',
  type: 'text',
  topic: null,
  category_id: null,
  position: 0,
  created_at: '2026-10-01T00:00:00Z',
};

const entry = (overrides: Partial<ChannelUnreadEntry> = {}): ChannelUnreadEntry => ({
  serverId: 'srv',
  lastMessageId: 'm2',
  lastMessageAt: '2026-11-02T12:02:00Z',
  lastReadMessageId: null,
  lastReadAt: null,
  unread: true,
  mentionCount: 0,
  notificationLevel: 'mentions',
  ...overrides,
});

const renderItem = async (state: UnreadState | null) => {
  const item = <ChannelItem channel={channel} canManage={false} onDelete={jest.fn()} onEdit={jest.fn()} />;
  const wrap = (children: ReactElement) =>
    state ? (
      <UnreadContext.Provider value={{ state, setActiveChannel: jest.fn(), markAllRead: jest.fn() }}>
        {children}
      </UnreadContext.Provider>
    ) : (
      children
    );
  await render(wrap(item));
};

describe('ChannelItem unread marks (CA1 de SCRUM-75)', () => {
  it('shows the channel bold with a dot when it has unread messages', async () => {
    await renderItem({ byChannel: { c1: entry() } });

    expect(screen.getByLabelText('Mensajes sin leer en el canal general')).toBeTruthy();
    expect(screen.getByText('# general').props.className).toContain('font-bold');
  });

  it('shows nothing when everything is read', async () => {
    await renderItem({ byChannel: { c1: entry({ unread: false }) } });

    expect(screen.queryByLabelText(/sin leer/)).toBeNull();
    expect(screen.getByText('# general').props.className).not.toContain('font-bold');
  });

  it('does not mark a channel the state does not know', async () => {
    await renderItem({ byChannel: {} });

    expect(screen.queryByLabelText(/sin leer/)).toBeNull();
  });

  it('works without the unread provider', async () => {
    await renderItem(null);

    expect(screen.getByText('# general')).toBeTruthy();
    expect(screen.queryByLabelText(/sin leer/)).toBeNull();
  });

  // Mentions do not exist yet (the count is 0), but the style is ready for them (CA3).
  it('uses a red pill with the count instead of the dot when there are mentions', async () => {
    await renderItem({ byChannel: { c1: entry({ mentionCount: 2 }) } });

    expect(screen.getByLabelText('2 menciones sin leer en el canal general')).toBeTruthy();
    expect(screen.getByText('2')).toBeTruthy();
    expect(screen.queryByLabelText('Mensajes sin leer en el canal general')).toBeNull();
  });
});

const setting = (overrides: Partial<NotificationSetting>): NotificationSetting => ({
  scopeType: 'server',
  scopeId: 'srv',
  serverId: 'srv',
  level: null,
  muted: false,
  updatedAt: '2026-11-29T12:00:00Z',
  ...overrides,
});

const settingsOf = (...settings: NotificationSetting[]): NotificationSettingsContextValue => ({
  state: { byScope: Object.fromEntries(settings.map(s => [`${s.scopeType}:${s.scopeId}`, s])), sinceLoad: {} },
  pending: {},
  setServer: jest.fn(),
  setChannel: jest.fn(),
  resetServer: jest.fn(),
  resetChannel: jest.fn(),
});

const withSettings = (state: UnreadState, settings: NotificationSettingsContextValue, item: Channel = channel) => (
  <UnreadContext.Provider value={{ state, setActiveChannel: jest.fn(), markAllRead: jest.fn() }}>
    <NotificationSettingsContext.Provider value={settings}>
      <ChannelItem channel={item} canManage={false} onDelete={jest.fn()} onEdit={jest.fn()} />
    </NotificationSettingsContext.Provider>
  </UnreadContext.Provider>
);

describe('ChannelItem notification levels (SCRUM-77 and SCRUM-78)', () => {
  it('with the level all, news without mentions get the red dot', async () => {
    await render(withSettings({ byChannel: { c1: entry({ notificationLevel: 'all' }) } }, settingsOf()));

    expect(screen.getByLabelText('Mensajes nuevos en el canal general')).toBeTruthy();
    expect(screen.queryByLabelText('Mensajes sin leer en el canal general')).toBeNull();
  });

  it('a muted channel is dimmed with the crossed bell', async () => {
    await render(withSettings({ byChannel: {} }, settingsOf(setting({ scopeType: 'channel', scopeId: 'c1', muted: true }))));

    expect(screen.getByLabelText('El canal general está silenciado')).toBeTruthy();
    expect(screen.getByText('# general').props.className).toContain('text-[#72767d]');
  });

  // chat resolves every channel of a muted server to none, which is what the answer of /unread says.
  it('a channel of a muted server loses the red pill but keeps the dot', async () => {
    await render(withSettings({ byChannel: { c1: entry({ mentionCount: 2, notificationLevel: 'none' }) } }, settingsOf(setting({ muted: true }))));

    expect(screen.getByLabelText('El canal general está silenciado')).toBeTruthy();
    expect(screen.getByLabelText('Mensajes sin leer en el canal general')).toBeTruthy();
    expect(screen.queryByLabelText(/menciones sin leer/)).toBeNull();
    expect(screen.getByText('# general').props.className).not.toContain('font-bold');
  });

  it('unmuting the server brings the pill back and the name is no longer dimmed', async () => {
    await render(withSettings({ byChannel: { c1: entry({ mentionCount: 2, notificationLevel: 'mentions' }) } }, settingsOf(setting({ muted: false }))));

    expect(screen.getByLabelText('2 menciones sin leer en el canal general')).toBeTruthy();
    expect(screen.queryByLabelText('El canal general está silenciado')).toBeNull();
    expect(screen.getByText('# general').props.className).toContain('font-bold');
  });

  it('a voice channel of a muted server is not dimmed: it has no messages to notify', async () => {
    await render(withSettings({ byChannel: {} }, settingsOf(setting({ muted: true })), { ...channel, type: 'voice' }));

    expect(screen.queryByLabelText(/silenciado/)).toBeNull();
  });
});
