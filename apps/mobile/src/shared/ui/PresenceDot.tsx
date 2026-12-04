import { View } from 'react-native';
import { PRESENCE_LABELS } from '@discordia/core';
import type { PresenceStatus } from '@discordia/api';

const COLORS: Record<PresenceStatus, string> = {
  online: '#3ba55d',
  idle: '#faa61a',
  dnd: '#ed4245',
  offline: '#747f8d',
};

interface PresenceDotProps {
  status: PresenceStatus;
  /** Color of the ring that separates the dot from the avatar: the one of the panel behind. */
  ring: string;
  /** `lg` for the big avatar of a profile. */
  size?: 'sm' | 'lg';
}

// Drawn on the bottom right corner of an avatar whose container is the positioning context. The
// label tells the status apart without relying on the color, like the web.
export function PresenceDot({ status, ring, size = 'sm' }: PresenceDotProps) {
  const diameter = size === 'lg' ? 22 : 12;
  // Where the corner of a round avatar is: closer in for the big ones.
  const offset = size === 'lg' ? 2 : -2;
  return (
    <View
      accessible
      accessibilityRole="image"
      accessibilityLabel={PRESENCE_LABELS[status]}
      style={{
        position: 'absolute',
        right: offset,
        bottom: offset,
        width: diameter,
        height: diameter,
        borderRadius: diameter / 2,
        backgroundColor: COLORS[status],
        borderWidth: 2,
        borderColor: ring,
      }}
    />
  );
}
