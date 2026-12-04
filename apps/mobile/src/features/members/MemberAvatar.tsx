import { Image, Text, View } from 'react-native';
import type { PresenceStatus } from '@discordia/api';
import { PresenceDot } from '@/shared/ui/PresenceDot';

interface MemberAvatarProps {
  name: string;
  avatarUrl: string | null;
  /** Null while the status is not known: no dot, rather than a "disconnected" that may be false. */
  status: PresenceStatus | null;
}

// The photo is decorative: the row already says the name next to it. The dot sits outside the
// clipped circle so the avatar's overflow does not cut it.
export function MemberAvatar({ name, avatarUrl, status }: MemberAvatarProps) {
  return (
    <View className="mr-3 shrink-0">
      <View className="w-8 h-8 rounded-full bg-[#7289da] items-center justify-center overflow-hidden">
        {avatarUrl ? (
          <Image
            source={{ uri: avatarUrl }}
            testID="member-photo"
            accessibilityElementsHidden
            className="w-full h-full"
          />
        ) : (
          <Text className="text-white text-sm font-bold">{(name.trim()[0] ?? '?').toUpperCase()}</Text>
        )}
      </View>
      {status && <PresenceDot status={status} ring="#2c2f33" />}
    </View>
  );
}
