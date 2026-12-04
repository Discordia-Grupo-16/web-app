import type { ReactNode } from 'react';
import { View } from 'react-native';
import { PRESENCE_IDLE_MINUTES } from '@/shared/config/env';
import { useIdleActivity } from '@/shared/hooks/useIdleActivity';

// Root of every screen with a session: it watches the touches to tell when the user is idle. It has
// to be under the realtime provider, because the hook needs its context.
export function ActivityBoundary({ children }: { children: ReactNode }) {
  const onTouch = useIdleActivity(PRESENCE_IDLE_MINUTES);
  return (
    <View testID="activity-boundary" className="flex-1 bg-[#23272a]" onStartShouldSetResponderCapture={onTouch}>
      {children}
    </View>
  );
}
