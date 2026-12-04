import { render as rntlRender, screen, userEvent } from '@testing-library/react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { formatMutedUntil, useVoice, VOICE_DISCONNECT_TEXTS, VOICE_TEXTS, type VoiceChannelRef } from '@discordia/core';
import { voiceValue } from './testing';
import { VoiceBar } from './VoiceBar';

const mockPush = jest.fn();
jest.mock('expo-router', () => ({ useRouter: () => ({ push: mockPush }) }));
jest.mock('@discordia/core', () => ({ ...jest.requireActual('@discordia/core'), useVoice: jest.fn() }));

const metrics = { frame: { x: 0, y: 0, width: 390, height: 844 }, insets: { top: 0, left: 0, right: 0, bottom: 24 } };
const render = (ui: React.ReactElement) => rntlRender(<SafeAreaProvider initialMetrics={metrics}>{ui}</SafeAreaProvider>);

const general: VoiceChannelRef = { id: 'c1', serverId: 's1', name: 'General' };
const juegos: VoiceChannelRef = { id: 'c2', serverId: 's1', name: 'Juegos' };

const connected = (
  extra: {
    reconnecting?: boolean;
    micAvailable?: boolean;
    muted?: boolean;
    micPending?: boolean;
    cameraPending?: boolean;
    cameraOn?: boolean;
    serverMuted?: boolean;
    serverMutedUntil?: string | null;
  } = {},
) => ({
  status: 'connected' as const,
  channel: general,
  micAvailable: extra.micAvailable ?? true,
  micBlocked: false,
  muted: extra.muted ?? false,
  micPending: extra.micPending ?? false,
  cameraPending: extra.cameraPending ?? false,
  cameraProblem: null,
  reconnecting: extra.reconnecting ?? false,
  serverMuted: extra.serverMuted ?? false,
  serverMutedUntil: extra.serverMutedUntil ?? null,
  participants: extra.cameraOn ? [{ userId: 'me', isLocal: true, muted: false, cameraOn: true, joinedAt: 1, seenOrder: 0 }] : [],
});

describe('VoiceBar', () => {
  beforeEach(() => jest.clearAllMocks());

  it('shows nothing without a call', async () => {
    jest.mocked(useVoice).mockReturnValue(voiceValue());
    await render(<VoiceBar />);

    expect(screen.queryByText('Conectado a')).toBeNull();
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('takes you back to the call screen', async () => {
    jest.mocked(useVoice).mockReturnValue(
      voiceValue({
        call: { status: 'connected', channel: general, micAvailable: true, micBlocked: false, muted: false, micPending: false, cameraPending: false, cameraProblem: null, reconnecting: false, serverMuted: false, serverMutedUntil: null, participants: [] },
      }),
    );
    await render(<VoiceBar />);

    expect(screen.getByText('General')).toBeTruthy();
    await userEvent.setup().press(screen.getByRole('link'));
    expect(mockPush).toHaveBeenCalledWith({
      pathname: '/server/[serverId]/channel/[channelId]',
      params: { serverId: 's1', channelId: 'c1', name: 'General', type: 'voice' },
    });
  });

  it('shows why the call ended until it is dismissed', async () => {
    const value = voiceValue({ call: { status: 'disconnected', channel: general, reason: 'app_backgrounded' } });
    jest.mocked(useVoice).mockReturnValue(value);
    await render(<VoiceBar />);

    expect(screen.getByRole('alert')).toHaveTextContent(VOICE_DISCONNECT_TEXTS.app_backgrounded);
    await userEvent.setup().press(screen.getByRole('button', { name: 'Cerrar aviso' }));
    expect(value.dismiss).toHaveBeenCalled();
  });

  it('leaves the call without opening it (CA1 de SCRUM-52, Salir de canal de voz)', async () => {
    const value = voiceValue({ call: connected() });
    jest.mocked(useVoice).mockReturnValue(value);
    await render(<VoiceBar />);

    await userEvent.setup().press(screen.getByRole('button', { name: 'Salir de la llamada' }));

    expect(value.leave).toHaveBeenCalled();
    expect(mockPush).not.toHaveBeenCalled();
  });

  it('waits for a join in progress before letting the user leave', async () => {
    const value = voiceValue({ call: connected(), attempt: { status: 'connecting', channel: juegos } });
    jest.mocked(useVoice).mockReturnValue(value);
    await render(<VoiceBar />);

    const leave = screen.getByRole('button', { name: 'Salir de la llamada' });
    expect(leave).toBeDisabled();
    await userEvent.setup().press(leave);
    expect(value.leave).not.toHaveBeenCalled();
  });

  it('shows that the call is reconnecting', async () => {
    jest.mocked(useVoice).mockReturnValue(voiceValue({ call: connected({ reconnecting: true }) }));
    await render(<VoiceBar />);

    expect(screen.getByText('Reconectando…')).toBeTruthy();
    expect(screen.queryByText('Conectado a')).toBeNull();
    expect(screen.getByRole('button', { name: 'Salir de la llamada' })).toBeEnabled();
  });

  it.each(['connection_lost', 'app_backgrounded'] as const)('offers to rejoin after %s', async (reason) => {
    const value = voiceValue({ call: { status: 'disconnected', channel: general, reason } });
    jest.mocked(useVoice).mockReturnValue(value);
    await render(<VoiceBar />);

    await userEvent.setup().press(screen.getByRole('button', { name: 'Volver a unirse' }));

    expect(value.rejoin).toHaveBeenCalled();
    expect(value.join).not.toHaveBeenCalled();
  });

  it.each(['other_device', 'kicked'] as const)('does not offer to rejoin after %s', async (reason) => {
    jest.mocked(useVoice).mockReturnValue(voiceValue({ call: { status: 'disconnected', channel: general, reason } }));
    await render(<VoiceBar />);

    expect(screen.queryByRole('button', { name: 'Volver a unirse' })).toBeNull();
  });

  it.each([
    ['active', {}, 'Silenciar micrófono', false],
    ['muted', { muted: true }, 'Activar micrófono', true],
    ['without microphone', { micAvailable: false, muted: true }, 'Activar micrófono', true],
  ] as const)('shows the microphone %s', async (_label, state, name, selected) => {
    jest.mocked(useVoice).mockReturnValue(voiceValue({ call: connected(state) }));
    await render(<VoiceBar />);

    const button = screen.getByRole('button', { name });
    if (selected) expect(button).toBeSelected();
    else expect(button).not.toBeSelected();
  });

  it('tells that there is no microphone (CA2 de SCRUM-53, Silenciar micrófono propio)', async () => {
    jest.mocked(useVoice).mockReturnValue(voiceValue({ call: connected({ micAvailable: false, muted: true }) }));
    await render(<VoiceBar />);

    expect(screen.getByRole('button', { name: 'Activar micrófono' }).props.accessibilityHint).toBe(
      'Estás conectado sin micrófono: los demás no te escuchan.',
    );
  });

  it('mutes from the bar without opening the call (CA1 de SCRUM-53, Silenciar micrófono propio)', async () => {
    const value = voiceValue({ call: connected() });
    jest.mocked(useVoice).mockReturnValue(value);
    await render(<VoiceBar />);

    await userEvent.setup().press(screen.getByRole('button', { name: 'Silenciar micrófono' }));

    expect(value.toggleMute).toHaveBeenCalled();
    expect(mockPush).not.toHaveBeenCalled();
  });

  it('waits while the microphone is being turned on', async () => {
    const value = voiceValue({ call: connected({ muted: true, micPending: true }) });
    jest.mocked(useVoice).mockReturnValue(value);
    await render(<VoiceBar />);

    const button = screen.getByRole('button', { name: 'Activar micrófono' });
    expect(button).toBeDisabled();
    expect(button).toBeBusy();
    await userEvent.setup().press(button);
    expect(value.toggleMute).not.toHaveBeenCalled();
  });

  it('waits for a join in progress before letting the user mute', async () => {
    jest.mocked(useVoice).mockReturnValue(voiceValue({ call: connected(), attempt: { status: 'connecting', channel: juegos } }));
    await render(<VoiceBar />);

    expect(screen.getByRole('button', { name: 'Silenciar micrófono' })).toBeDisabled();
  });

  it('has no microphone button without a call', async () => {
    jest.mocked(useVoice).mockReturnValue(voiceValue());
    await render(<VoiceBar />);

    expect(screen.queryByRole('button', { name: /micrófono/ })).toBeNull();
  });
});

describe('VoiceBar with a moderator mute (SCRUM-71)', () => {
  beforeEach(() => jest.clearAllMocks());

  const until = '2099-01-01T15:30:00Z';

  it('blocks the microphone and says why, with the hour', async () => {
    jest.mocked(useVoice).mockReturnValue(
      voiceValue({ call: connected({ muted: true, serverMuted: true, serverMutedUntil: until }) }),
    );
    await render(<VoiceBar />);

    const button = screen.getByRole('button', { name: 'Activar micrófono' });
    expect(button).toBeDisabled();
    // The bar only says the short text: the full phrase lives in the call screen.
    expect(screen.getByRole('alert')).toHaveTextContent(VOICE_TEXTS.serverMutedShortUntil(formatMutedUntil(until)));
    expect(screen.queryByText(VOICE_TEXTS.serverMutedUntil(formatMutedUntil(until)))).toBeNull();
    // The microphone button keeps describing itself with the full phrase.
    expect(button).toHaveProp('accessibilityHint', VOICE_TEXTS.serverMutedUntil(formatMutedUntil(until)));
  });

  it('says it without the hour until chat answers', async () => {
    jest.mocked(useVoice).mockReturnValue(voiceValue({ call: connected({ muted: true, serverMuted: true }) }));
    await render(<VoiceBar />);

    expect(screen.getByRole('alert')).toHaveTextContent(VOICE_TEXTS.serverMutedShort);
    expect(screen.getByRole('button', { name: 'Activar micrófono' })).toHaveProp(
      'accessibilityHint',
      VOICE_TEXTS.serverMuted,
    );
  });

  it('shows nothing of it, and leaves the microphone alone, without the mute', async () => {
    jest.mocked(useVoice).mockReturnValue(voiceValue({ call: connected() }));
    await render(<VoiceBar />);

    expect(screen.queryByText(VOICE_TEXTS.serverMuted)).toBeNull();
    expect(screen.getByRole('button', { name: 'Silenciar micrófono' })).toBeEnabled();
  });
});

describe('VoiceBar and the camera (SCRUM-59, Video en llamada)', () => {
  beforeEach(() => jest.clearAllMocks());

  it.each([
    ['off', {}, VOICE_TEXTS.enableCamera, false],
    ['on', { cameraOn: true }, VOICE_TEXTS.disableCamera, true],
  ] as const)('shows the camera %s', async (_label, state, name, selected) => {
    jest.mocked(useVoice).mockReturnValue(voiceValue({ call: connected(state) }));
    await render(<VoiceBar />);

    const button = screen.getByRole('button', { name });
    if (selected) expect(button).toBeSelected();
    else expect(button).not.toBeSelected();
    expect(button).toBeEnabled();
  });

  it('turns the camera on and off from the bar without opening the call', async () => {
    const value = voiceValue({ call: connected() });
    jest.mocked(useVoice).mockReturnValue(value);
    await render(<VoiceBar />);

    await userEvent.setup().press(screen.getByRole('button', { name: VOICE_TEXTS.enableCamera }));

    expect(value.toggleCamera).toHaveBeenCalledTimes(1);
    expect(mockPush).not.toHaveBeenCalled();
  });

  it('is between the microphone and the way out', async () => {
    jest.mocked(useVoice).mockReturnValue(voiceValue({ call: connected() }));
    await render(<VoiceBar />);

    const names = screen.getAllByRole('button').map((b) => b.props.accessibilityLabel);
    expect(names).toEqual([VOICE_TEXTS.mute, VOICE_TEXTS.enableCamera, VOICE_TEXTS.leave]);
  });

  it('waits while the camera is being turned on', async () => {
    const value = voiceValue({ call: connected({ cameraPending: true }) });
    jest.mocked(useVoice).mockReturnValue(value);
    await render(<VoiceBar />);

    const button = screen.getByRole('button', { name: VOICE_TEXTS.enableCamera });
    expect(button).toBeDisabled();
    expect(button).toBeBusy();
    await userEvent.setup().press(button);
    expect(value.toggleCamera).not.toHaveBeenCalled();
  });

  it('waits for a join in progress before turning the camera on', async () => {
    jest.mocked(useVoice).mockReturnValue(voiceValue({ call: connected(), attempt: { status: 'connecting', channel: juegos } }));
    await render(<VoiceBar />);

    expect(screen.getByRole('button', { name: VOICE_TEXTS.enableCamera })).toBeDisabled();
  });

  it('blocks the camera of someone a moderator muted, and says why in the hint (ADR-0020)', async () => {
    const until = '2099-01-01T15:30:00Z';
    jest.mocked(useVoice).mockReturnValue(
      voiceValue({ call: connected({ muted: true, serverMuted: true, serverMutedUntil: until }) }),
    );
    await render(<VoiceBar />);

    const button = screen.getByRole('button', { name: VOICE_TEXTS.enableCamera });
    expect(button).toBeDisabled();
    expect(button.props.accessibilityHint).toBe(VOICE_TEXTS.serverMutedUntil(formatMutedUntil(until)));
  });

  it('has no camera hint without the mute', async () => {
    jest.mocked(useVoice).mockReturnValue(voiceValue({ call: connected() }));
    await render(<VoiceBar />);

    expect(screen.getByRole('button', { name: VOICE_TEXTS.enableCamera }).props.accessibilityHint).toBeUndefined();
  });

  it('has no camera button without a call', async () => {
    jest.mocked(useVoice).mockReturnValue(voiceValue());
    await render(<VoiceBar />);

    expect(screen.queryByRole('button', { name: VOICE_TEXTS.enableCamera })).toBeNull();
  });
});
