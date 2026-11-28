import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
    useVoice,
    useVoiceCallParticipants,
    VOICE_JOIN_ERROR_TEXTS,
    VOICE_TEXTS,
    VoiceSpeakersContext,
    type CameraProblem,
    type VoiceChannelRef,
    type VoiceJoinError,
} from '@discordia/core';
import { voiceValue } from './testing';
import { VoiceChannelPanel } from './VoiceChannelPanel';

// vi.mock is hoisted above the imports, so the default list of the call is hoisted with it.
const { ANA_ONLY } = vi.hoisted(() => ({
    ANA_ONLY: [{ userId: 'u1', name: 'Ana', userAvatar: '', loading: false, muted: true }],
}));

vi.mock('@discordia/core', async (importOriginal) => ({
    ...(await importOriginal<typeof import('@discordia/core')>()),
    useVoice: vi.fn(),
    useVoiceCallParticipants: vi.fn(() => ANA_ONLY),
}));

const general: VoiceChannelRef = { id: 'c1', serverId: 's1', name: 'General' };
const other: VoiceChannelRef = { id: 'c2', serverId: 's1', name: 'Juegos' };

const connectedTo = (
    channel: VoiceChannelRef,
    extra: {
        micAvailable?: boolean;
        micBlocked?: boolean;
        serverMuted?: boolean;
        serverMutedUntil?: string | null;
        cameraProblem?: CameraProblem | null;
    } = {},
) => ({
    status: 'connected' as const,
    channel,
    micAvailable: extra.micAvailable ?? true,
    micBlocked: extra.micBlocked ?? false,
    muted: !(extra.micAvailable ?? true),
    micPending: false,
    reconnecting: false,
    serverMuted: extra.serverMuted ?? false,
    serverMutedUntil: extra.serverMutedUntil ?? null,
    cameraPending: false,
    cameraProblem: extra.cameraProblem ?? null,
    participants: [],
});

describe('VoiceChannelPanel', () => {
    beforeEach(() => {
        vi.mocked(useVoice).mockReturnValue(voiceValue());
        vi.mocked(useVoiceCallParticipants).mockReturnValue(ANA_ONLY);
    });

    it('offers to join without connecting on open', async () => {
        const value = voiceValue();
        vi.mocked(useVoice).mockReturnValue(value);
        render(<VoiceChannelPanel channel={general} canJoin />);

        expect(value.join).not.toHaveBeenCalled();
        await userEvent.click(screen.getByRole('button', { name: 'Unirse' }));
        expect(value.join).toHaveBeenCalledWith(general);
    });

    it('shows that it is connecting', () => {
        vi.mocked(useVoice).mockReturnValue(voiceValue({ attempt: { status: 'connecting', channel: general } }));
        render(<VoiceChannelPanel channel={general} canJoin />);

        expect(screen.getByRole('button', { name: VOICE_TEXTS.connecting })).toBeDisabled();
    });

    it.each([
        ['forbidden', 'No tenés permiso para unirte a este canal.', false],
        ['not-found', 'Este canal ya no existe.', false],
        ['not-voice', 'Este canal no es de voz.', false],
        ['unavailable', 'La voz no está disponible en este momento.', true],
        ['network', 'No hay conexión.', true],
    ] as const)('shows the %s error, with retry only when it can work', async (error: VoiceJoinError, text, retryable) => {
        const value = voiceValue({ attempt: { status: 'failed', channel: general, error } });
        vi.mocked(useVoice).mockReturnValue(value);
        render(<VoiceChannelPanel channel={general} canJoin />);

        expect(screen.getByRole('alert')).toHaveTextContent(text);
        expect(screen.queryByRole('button', { name: 'Unirse' })).not.toBeInTheDocument();
        const retry = screen.queryByRole('button', { name: 'Reintentar' });
        expect(Boolean(retry)).toBe(retryable);
        if (retry) {
            await userEvent.click(retry);
            expect(value.retry).toHaveBeenCalled();
        }
    });

    it('shows the call and its tiles, never "Unirse", in the connected channel', () => {
        vi.mocked(useVoice).mockReturnValue(voiceValue({ call: connectedTo(general) }));
        render(<VoiceChannelPanel channel={general} canJoin />);

        expect(screen.getByText('Ana')).toBeInTheDocument();
        expect(screen.queryByRole('button', { name: 'Unirse' })).not.toBeInTheDocument();
    });

    it('draws the call as a grid of tiles, not as the list of rows (SCRUM-59, C8)', () => {
        vi.mocked(useVoice).mockReturnValue(voiceValue({ call: connectedTo(general) }));
        render(<VoiceChannelPanel channel={general} canJoin />);

        expect(screen.getByRole('list', { name: 'Participantes de la llamada' })).toBeInTheDocument();
        expect(screen.queryByRole('list', { name: 'Participantes del canal' })).not.toBeInTheDocument();
    });

    it.each([
        ['denied', VOICE_TEXTS.cameraDenied],
        ['blocked', VOICE_TEXTS.cameraBlockedWeb],
        ['unavailable', VOICE_TEXTS.cameraUnavailable],
    ] as const)('tells in the call why the camera did not turn on: %s (SCRUM-59)', (cameraProblem, text) => {
        vi.mocked(useVoice).mockReturnValue(voiceValue({ call: connectedTo(general, { cameraProblem }) }));
        render(<VoiceChannelPanel channel={general} canJoin />);

        expect(screen.getByRole('status')).toHaveTextContent(text);
    });

    it('says nothing of a camera problem that is not there', () => {
        vi.mocked(useVoice).mockReturnValue(voiceValue({ call: connectedTo(general) }));
        render(<VoiceChannelPanel channel={general} canJoin />);

        expect(screen.queryByRole('status')).not.toBeInTheDocument();
    });

    it('tells in the call that a moderator took the microphone away (SCRUM-71)', () => {
        vi.mocked(useVoice).mockReturnValue(voiceValue({ call: connectedTo(general, { serverMuted: true }) }));
        render(<VoiceChannelPanel channel={general} canJoin />);

        expect(screen.getByRole('status')).toHaveTextContent(VOICE_TEXTS.serverMuted);
    });

    it('reserves the room of the scrollbar, so the measured width does not change when it shows up', () => {
        vi.mocked(useVoice).mockReturnValue(voiceValue({ call: connectedTo(general) }));
        render(<VoiceChannelPanel channel={general} canJoin />);

        const panel = screen.getByRole('region', { name: 'Llamada' });
        expect(panel).toHaveClass('overflow-y-auto', '[scrollbar-gutter:stable]');
    });

    it('lets the grid use the whole panel, without a maximum width (C9)', () => {
        vi.mocked(useVoice).mockReturnValue(voiceValue({ call: connectedTo(general) }));
        render(<VoiceChannelPanel channel={general} canJoin />);

        const panel = screen.getByRole('region', { name: 'Llamada' });
        const grid = within(panel).getByRole('list', { name: 'Participantes de la llamada' });
        // Nothing between the panel and the grid caps its width (the tiles' own labels do, and that is fine).
        for (let el = grid.parentElement; el && el !== panel; el = el.parentElement) {
            expect(el.className).not.toMatch(/max-w-/);
        }
    });

    it('says nothing of a mute that is not there', () => {
        vi.mocked(useVoice).mockReturnValue(voiceValue({ call: connectedTo(general) }));
        render(<VoiceChannelPanel channel={general} canJoin />);

        expect(screen.queryByText(VOICE_TEXTS.serverMuted)).not.toBeInTheDocument();
    });

    it('highlights in the call who is speaking, and nobody who is muted (SCRUM-56)', () => {
        vi.mocked(useVoice).mockReturnValue(voiceValue({ call: connectedTo(general) }));
        vi.mocked(useVoiceCallParticipants).mockReturnValue([
            { userId: 'u1', name: 'Ana', userAvatar: '', loading: false, muted: false },
            { userId: 'u2', name: 'Beto', userAvatar: '', loading: false, muted: true },
            { userId: 'u3', name: 'Cora', userAvatar: '', loading: false, muted: false },
        ]);
        render(
            <VoiceSpeakersContext.Provider value={new Set(['u1', 'u2'])}>
                <VoiceChannelPanel channel={general} canJoin />
            </VoiceSpeakersContext.Provider>,
        );

        const items = screen.getAllByRole('listitem');
        expect(items.filter((i) => i.hasAttribute('data-speaking')).map((i) => i.textContent)).toEqual(['AAna']);
    });

    it('mutes someone locally from the call list, with no button on the own row (SCRUM-57)', async () => {
        const value = voiceValue({ call: connectedTo(general) });
        vi.mocked(useVoice).mockReturnValue(value);
        vi.mocked(useVoiceCallParticipants).mockReturnValue([
            { userId: 'u1', name: 'Ana', userAvatar: '', loading: false, muted: false, isSelf: false },
            { userId: 'me', name: 'Milton', userAvatar: '', loading: false, muted: false, isSelf: true },
        ]);
        render(<VoiceChannelPanel channel={general} canJoin />);

        const [ana, me] = screen.getAllByRole('listitem');
        expect(within(me).queryByRole('button')).not.toBeInTheDocument();
        await userEvent.click(within(ana).getByRole('button', { name: VOICE_TEXTS.localMute }));

        expect(value.toggleLocalMute).toHaveBeenCalledTimes(1);
        expect(value.toggleLocalMute).toHaveBeenCalledWith('u1');
    });

    it('offers to join another channel while in a call', () => {
        vi.mocked(useVoice).mockReturnValue(voiceValue({ call: connectedTo(other) }));
        render(<VoiceChannelPanel channel={general} canJoin />);

        expect(screen.getByRole('button', { name: 'Unirse' })).toBeInTheDocument();
    });

    it('warns about the missing microphone, with instructions when it is blocked', () => {
        vi.mocked(useVoice).mockReturnValue(voiceValue({ call: connectedTo(general, { micAvailable: false, micBlocked: true }) }));
        render(<VoiceChannelPanel channel={general} canJoin />);

        expect(screen.getByRole('status')).toHaveTextContent(VOICE_TEXTS.noMic);
        expect(screen.getByRole('status')).toHaveTextContent(VOICE_TEXTS.micBlockedWeb);
    });

    it('warns without instructions when the microphone was only denied', () => {
        vi.mocked(useVoice).mockReturnValue(voiceValue({ call: connectedTo(general, { micAvailable: false }) }));
        render(<VoiceChannelPanel channel={general} canJoin />);

        expect(screen.getByRole('status')).toHaveTextContent(VOICE_TEXTS.noMic);
        expect(screen.getByRole('status')).not.toHaveTextContent(VOICE_TEXTS.micBlockedWeb);
    });

    it('offers to enable the audio when the browser blocked it', async () => {
        const value = voiceValue({ call: connectedTo(general), audioBlocked: true });
        vi.mocked(useVoice).mockReturnValue(value);
        render(<VoiceChannelPanel channel={general} canJoin />);

        await userEvent.click(screen.getByRole('button', { name: 'Activar audio' }));
        expect(value.startAudio).toHaveBeenCalled();
    });

    it('says voice is not available without an adapter', () => {
        vi.mocked(useVoice).mockReturnValue(voiceValue({ available: false }));
        render(<VoiceChannelPanel channel={general} canJoin />);

        expect(screen.queryByRole('button', { name: 'Unirse' })).not.toBeInTheDocument();
        expect(screen.getByText('La voz no está disponible en este momento.')).toBeInTheDocument();
    });

    it('does not offer to join without the voice permissions (CA2 de SCRUM-51, Unirse a canal de voz de servidor)', () => {
        render(<VoiceChannelPanel channel={general} canJoin={false} />);

        expect(screen.queryByRole('button', { name: 'Unirse' })).not.toBeInTheDocument();
        expect(screen.getByText(VOICE_JOIN_ERROR_TEXTS.forbidden)).toBeInTheDocument();
    });

    it('keeps showing the call of this channel without the voice permissions', () => {
        vi.mocked(useVoice).mockReturnValue(voiceValue({ call: connectedTo(general) }));
        render(<VoiceChannelPanel channel={general} canJoin={false} />);

        expect(screen.getByText('Estás en la llamada')).toBeInTheDocument();
        expect(screen.queryByText(VOICE_JOIN_ERROR_TEXTS.forbidden)).not.toBeInTheDocument();
    });
});
