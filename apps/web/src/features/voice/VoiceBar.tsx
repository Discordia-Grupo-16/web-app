import { useId } from 'react';
import { Link } from 'react-router-dom';
import { Mic, MicOff, PhoneOff, Signal, Video, VideoOff, X } from 'lucide-react';
import { canRejoin, useVoice, VOICE_DISCONNECT_TEXTS, VOICE_TEXTS } from '@discordia/core';
import { serverMutedShortText, serverMutedText } from './serverMutedText';

const channelPath = (serverId: string, channelId: string) => `/servers/${serverId}/channels/${channelId}`;

const barStyle = { background: '#292b2f', borderTop: '1px solid #202225' };

// The way back to the call, and out of it, from any screen, including another server.
export const VoiceBar = () => {
    const { call, attempt, rejoin, leave, toggleMute, toggleCamera, dismiss } = useVoice();
    const noMicId = useId();
    const serverMutedId = useId();
    if (call.status === 'idle') return null;

    if (call.status === 'disconnected') {
        return (
            <div role="status" className="flex items-start gap-2 px-3 py-2 text-xs" style={{ ...barStyle, color: '#dcddde' }}>
                <div className="flex-1 min-w-0">
                    <p>{VOICE_DISCONNECT_TEXTS[call.reason]}</p>
                    {canRejoin(call.reason) && (
                        <button
                            onClick={rejoin}
                            className="mt-1.5 px-2.5 py-1 rounded text-xs font-semibold text-white transition-colors hover:brightness-110 focus-visible:outline-2 focus-visible:outline-white"
                            style={{ background: '#3ba55d' }}
                        >
                            {VOICE_TEXTS.rejoin}
                        </button>
                    )}
                </div>
                <button
                    onClick={dismiss}
                    aria-label="Cerrar aviso"
                    className="p-0.5 rounded shrink-0 focus-visible:outline-2 focus-visible:outline-white"
                    style={{ color: '#b9bbbe' }}
                >
                    <X size={14} />
                </button>
            </div>
        );
    }

    // Leaving does not cancel a join in progress: the button waits until it ends.
    const joining = attempt?.status === 'connecting';
    const noMic = !call.micAvailable;
    const micColor = noMic ? '#faa61a' : call.muted ? '#ed4245' : '#b9bbbe';
    // The state of the own camera is the one of the local participant (C4).
    const cameraOn = call.participants.find((p) => p.isLocal)?.cameraOn ?? false;
    const cameraLabel = cameraOn ? VOICE_TEXTS.disableCamera : VOICE_TEXTS.enableCamera;

    return (
        <div className="flex items-center gap-2 px-3 py-2" style={barStyle}>
            <div className="flex-1 min-w-0">
                <p
                    role="status"
                    className="flex items-center gap-1.5 text-xs font-semibold"
                    style={{ color: call.reconnecting ? '#faa61a' : '#3ba55d' }}
                >
                    <Signal size={14} aria-hidden />
                    {call.reconnecting ? VOICE_TEXTS.reconnecting : VOICE_TEXTS.connectedTo}
                </p>
                <Link
                    to={channelPath(call.channel.serverId, call.channel.id)}
                    className="block truncate text-xs hover:underline focus-visible:outline-2 focus-visible:outline-white rounded-sm"
                    style={{ color: '#b9bbbe' }}
                >
                    {call.channel.name}
                </Link>
                {call.serverMuted && (
                    <p role="status" className="text-xs mt-0.5 break-words" style={{ color: '#faa61a' }}>
                        {serverMutedShortText(call.serverMutedUntil)}
                    </p>
                )}
            </div>
            <button
                onClick={toggleMute}
                disabled={call.micPending || joining || call.serverMuted}
                aria-label={call.muted ? VOICE_TEXTS.unmute : VOICE_TEXTS.mute}
                aria-pressed={call.muted}
                aria-busy={call.micPending || undefined}
                aria-describedby={call.serverMuted ? serverMutedId : noMic ? noMicId : undefined}
                title={noMic ? VOICE_TEXTS.noMic : call.muted ? VOICE_TEXTS.unmute : VOICE_TEXTS.mute}
                className="p-1.5 rounded shrink-0 transition-colors hover:bg-white/10 focus-visible:outline-2 focus-visible:outline-white disabled:opacity-40 disabled:cursor-default disabled:hover:bg-transparent"
                style={{ color: micColor }}
            >
                {call.muted ? <MicOff size={18} /> : <Mic size={18} />}
            </button>
            {call.serverMuted && (
                <span id={serverMutedId} hidden>
                    {serverMutedText(call.serverMutedUntil)}
                </span>
            )}
            {noMic && (
                <span id={noMicId} hidden>
                    {VOICE_TEXTS.noMic}
                </span>
            )}
            <button
                onClick={toggleCamera}
                disabled={call.cameraPending || joining || call.serverMuted}
                aria-label={cameraLabel}
                aria-pressed={cameraOn}
                aria-busy={call.cameraPending || undefined}
                aria-describedby={call.serverMuted ? serverMutedId : undefined}
                title={cameraLabel}
                className="p-1.5 rounded shrink-0 transition-colors hover:bg-white/10 focus-visible:outline-2 focus-visible:outline-white disabled:opacity-40 disabled:cursor-default disabled:hover:bg-transparent"
                style={{ color: cameraOn ? '#3ba55d' : '#b9bbbe' }}
            >
                {cameraOn ? <Video size={18} /> : <VideoOff size={18} />}
            </button>
            <button
                onClick={leave}
                disabled={joining}
                aria-label={VOICE_TEXTS.leave}
                title={VOICE_TEXTS.leave}
                className="p-1.5 rounded shrink-0 transition-colors hover:bg-[#ed4245]/15 focus-visible:outline-2 focus-visible:outline-white disabled:opacity-40 disabled:cursor-default disabled:hover:bg-transparent"
                style={{ color: '#ed4245' }}
            >
                <PhoneOff size={18} />
            </button>
        </div>
    );
};
