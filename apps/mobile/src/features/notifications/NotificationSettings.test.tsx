import { Alert } from 'react-native';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import type { NotificationSetting } from '@discordia/api';
import { NotificationSettingsContext, type NotificationSettingsContextValue } from '@discordia/core';
import { ChannelNotificationButton, ServerNotificationButton } from './NotificationSettingsButton';

const setting = (overrides: Partial<NotificationSetting>): NotificationSetting => ({
  scopeType: 'server',
  scopeId: 's1',
  serverId: 's1',
  level: null,
  muted: false,
  updatedAt: '2026-11-29T12:00:00Z',
  ...overrides,
});

const contextOf = (settings: NotificationSetting[] = [], pending: Record<string, true> = {}): NotificationSettingsContextValue => ({
  state: { byScope: Object.fromEntries(settings.map(s => [`${s.scopeType}:${s.scopeId}`, s])), sinceLoad: {} },
  pending,
  setServer: jest.fn(async () => {}),
  setChannel: jest.fn(async () => {}),
  resetServer: jest.fn(async () => {}),
  resetChannel: jest.fn(async () => {}),
});

const renderChannel = async (context: NotificationSettingsContextValue) => {
  await render(
    <NotificationSettingsContext.Provider value={context}>
      <ChannelNotificationButton channelId="c1" serverId="s1" channelName="general" />
    </NotificationSettingsContext.Provider>,
  );
  await press(screen.getByLabelText('Notificaciones del canal'));
};

const renderServer = async (context: NotificationSettingsContextValue) => {
  await render(
    <NotificationSettingsContext.Provider value={context}>
      <ServerNotificationButton serverId="s1" serverName="Alfa" />
    </NotificationSettingsContext.Provider>,
  );
};

const radio = (name: string) => screen.getByRole('radio', { name });

// The act() is what flushes the re-render after the event, as in the other tests of the app.
const press = (element: ReturnType<typeof screen.getByText>) =>
  act(async () => {
    fireEvent.press(element);
  });
// A Switch does not react to a press: it reports through onValueChange.
const toggle = (value: boolean) =>
  act(async () => {
    fireEvent(screen.getByLabelText('Silenciar'), 'valueChange', value);
  });

afterEach(() => {
  jest.restoreAllMocks();
});

describe('the channel sheet', () => {
  it('choosing "Nada" sends the PUT of the channel with the level and the current silence', async () => {
    const context = contextOf();
    await renderChannel(context);

    expect(screen.getByText('Notificaciones de #general')).toBeTruthy();
    await press(radio('Nada'));

    expect(context.setChannel).toHaveBeenCalledWith('c1', { level: 'none', muted: false });
  });

  it('with nothing chosen it inherits and says what the server has; pressing the chosen one sends nothing', async () => {
    const context = contextOf([setting({ level: 'all' })]);
    await renderChannel(context);

    const inherit = radio('Igual que el servidor (Todos los mensajes)');
    expect(inherit.props.accessibilityState).toMatchObject({ checked: true });
    await press(inherit);
    expect(context.setChannel).not.toHaveBeenCalled();
  });

  it('going back to "Igual que el servidor" sends level null', async () => {
    const context = contextOf([setting({ scopeType: 'channel', scopeId: 'c1', level: 'all' })]);
    await renderChannel(context);

    await press(radio('Igual que el servidor (Solo menciones)'));

    expect(context.setChannel).toHaveBeenCalledWith('c1', { level: null, muted: false });
  });

  // CA3 of SCRUM-77: unmuting brings back the level that was chosen, because muting does not touch it.
  it('the switch mutes without changing the level', async () => {
    const context = contextOf([setting({ scopeType: 'channel', scopeId: 'c1', level: 'none' })]);
    await renderChannel(context);

    await toggle(true);

    expect(context.setChannel).toHaveBeenCalledWith('c1', { level: 'none', muted: true });
  });

  it('choosing a level on a muted channel keeps it muted', async () => {
    const context = contextOf([setting({ scopeType: 'channel', scopeId: 'c1', level: 'all', muted: true })]);
    await renderChannel(context);

    await press(radio('Nada'));

    expect(context.setChannel).toHaveBeenCalledWith('c1', { level: 'none', muted: true });
  });

  it('"Restablecer" calls the DELETE of the channel', async () => {
    const context = contextOf([setting({ scopeType: 'channel', scopeId: 'c1', muted: true })]);
    await renderChannel(context);

    await press(screen.getByText('Restablecer'));

    expect(context.resetChannel).toHaveBeenCalledWith('c1');
  });

  it('"Restablecer" is off when the channel is on its default', async () => {
    const context = contextOf();
    await renderChannel(context);

    await press(screen.getByText('Restablecer'));

    expect(context.resetChannel).not.toHaveBeenCalled();
  });

  it('a muted server says so, and the bell of the channel is crossed', async () => {
    await renderChannel(contextOf([setting({ muted: true })]));

    expect(screen.getByText('🔕')).toBeTruthy();
    expect(screen.getByText(/El servidor está silenciado/)).toBeTruthy();
  });

  it('waits while a request for the channel is on its way', async () => {
    const context = contextOf([], { 'channel:c1': true });
    await renderChannel(context);

    await press(radio('Nada'));

    expect(context.setChannel).not.toHaveBeenCalled();
    expect(screen.getByLabelText('Silenciar')).toHaveProp('disabled', true);
  });

  it.each([
    [403, 'Ya no tenés acceso a este canal o servidor.'],
    [404, 'Este canal ya no existe.'],
  ])('a %i says why and closes: the channel is gone from the user', async (status, text) => {
    const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => {});
    const context = contextOf();
    jest.mocked(context.setChannel).mockRejectedValueOnce({ response: { status } });
    await renderChannel(context);

    await press(radio('Nada'));

    await waitFor(() => expect(screen.queryByText('Notificaciones de #general')).toBeNull());
    expect(alert).toHaveBeenCalledWith('Notificaciones', text);
  });

  it('any other error stays in the sheet, so the user can try again', async () => {
    const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => {});
    const context = contextOf();
    jest.mocked(context.setChannel).mockRejectedValueOnce({ response: { status: 500 } });
    await renderChannel(context);

    await press(radio('Nada'));

    expect(await screen.findByText('No se pudo guardar la preferencia. Probá de nuevo.')).toBeTruthy();
    expect(screen.getByText('Notificaciones de #general')).toBeTruthy();
    expect(alert).not.toHaveBeenCalled();
  });

  it('"Cerrar" closes it', async () => {
    await renderChannel(contextOf());

    await press(screen.getByText('Cerrar'));

    expect(screen.queryByText('Notificaciones de #general')).toBeNull();
  });
});

describe('the server sheet', () => {
  it('has no inheriting option: with nothing chosen it shows the default', async () => {
    await renderServer(contextOf());
    expect(screen.getByText('🔔 Notificaciones')).toBeTruthy();

    await press(screen.getByLabelText('Notificaciones del servidor'));

    expect(screen.getByText('Notificaciones de Alfa')).toBeTruthy();
    expect(radio('Solo menciones').props.accessibilityState).toMatchObject({ checked: true });
    expect(screen.queryByRole('radio', { name: /Igual que el servidor/ })).toBeNull();
  });

  it('muting the server sends its PUT keeping the level, and the row says it is muted', async () => {
    const context = contextOf([setting({ level: 'all', muted: false })]);
    await renderServer(context);
    await press(screen.getByLabelText('Notificaciones del servidor'));

    await toggle(true);
    await press(screen.getByText('Restablecer'));

    expect(context.setServer).toHaveBeenCalledWith('s1', { level: 'all', muted: true });
    expect(context.resetServer).toHaveBeenCalledWith('s1');
  });

  it('the row of a muted server says so', async () => {
    await renderServer(contextOf([setting({ muted: true })]));

    expect(screen.getByText('🔕 Notificaciones (silenciado)')).toBeTruthy();
  });
});
