import { useLayoutEffect, useRef, useState } from 'react';
import { useVoice, useVoiceSpeakers, type ChannelParticipantView } from '@discordia/core';
import { bestGridLayout, TILE_GAP } from './gridColumns';
import { VoiceTile } from './VoiceTile';

// The size of the element, kept up to date while the panel changes (a window resize, a notice that shows up).
const useElementSize = <T extends HTMLElement>() => {
    const ref = useRef<T>(null);
    const [size, setSize] = useState({ width: 0, height: 0 });
    useLayoutEffect(() => {
        const el = ref.current;
        if (!el) return;
        const measure = (width: number, height: number) =>
            setSize((prev) => (prev.width === width && prev.height === height ? prev : { width, height }));
        // Before paint, so the first frame is not drawn with a wrong layout.
        const { width, height } = el.getBoundingClientRect();
        measure(width, height);
        if (typeof ResizeObserver === 'undefined') return;
        const observer = new ResizeObserver(([entry]) => {
            if (entry) measure(entry.contentRect.width, entry.contentRect.height);
        });
        observer.observe(el);
        return () => observer.disconnect();
    }, []);
    return [ref, size] as const;
};

// The call as a grid of tiles. Like VoiceCallParticipantList, it is the only reader of the speakers
// context, so a speaker change re-renders the grid and not the panel around it.
export const VoiceCallGrid = ({ participants }: { participants: ChannelParticipantView[] }) => {
    const speakingIds = useVoiceSpeakers();
    const { locallyMuted, toggleLocalMute } = useVoice();
    const [containerRef, { width, height }] = useElementSize<HTMLDivElement>();
    const { columns, tileWidth } = bestGridLayout(participants.length, width, height, TILE_GAP);
    return (
        // The container takes whatever the panel has left; the grid does not give it any size, it only
        // fills it (m-auto centers it, and stops centering when it is taller than the container).
        <div ref={containerRef} className="flex-1 min-h-0 flex">
            <ul
                aria-label="Participantes de la llamada"
                className="grid m-auto"
                style={{ gridTemplateColumns: `repeat(${columns}, ${tileWidth}px)`, gap: TILE_GAP }}
            >
                {participants.map((p) => (
                    <VoiceTile
                        key={p.userId}
                        participant={p}
                        // Muted never shows as speaking: the server takes ~0.5 s to notice a fresh mute (S8).
                        speaking={!p.muted && speakingIds.has(p.userId)}
                        locallyMuted={locallyMuted.has(p.userId)}
                        // The handler is the controller's, stable: wrapping it per tile would break the memo.
                        onToggleLocalMute={p.isSelf ? undefined : toggleLocalMute}
                    />
                ))}
            </ul>
        </div>
    );
};
