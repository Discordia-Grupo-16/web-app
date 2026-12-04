import { useState } from 'react';
import { Redirect, Stack, usePathname } from 'expo-router';
import { View, ActivityIndicator } from 'react-native';
import { NotificationSettingsProvider, UnreadProvider, useAuth } from '@discordia/core';
import type { User } from '@discordia/api';
import { ProfileButton } from '@/features/profile';
import { RealtimeProvider } from '@/features/chat';
import { buildAuthHref, LOGIN_ROUTE } from '@/features/auth';
import { IncomingTransferBanner } from '@/features/ownership';
import { IncidentBanner } from '@/features/incidents/IncidentBanner';
import { VoiceBar, VoiceProvider } from '@/features/voice';
import { notificationSettingsService, readStatesService } from '@/shared/api';
import { ActivityBoundary } from '@/shared/ui/ActivityBoundary';

export default function AppLayout() {
  const { token, isLoading, user, signedOutByUser } = useAuth();
  const pathname = usePathname();
  // The screen the user was on while the session was open, or the one a link opened. Once the
  // session ends the router passes through other paths on its way to the login: those must not
  // replace it.
  const [destination, setDestination] = useState(pathname);
  if (token && destination !== pathname) setDestination(pathname);
  // The layout unmounts when the session ends, so a link opened later mounts it again with the flag
  // still set: only a session closed while this layout was on screen drops the destination.
  const [arrivedSignedOut] = useState(signedOutByUser);

  if (isLoading) {
    return (
      <View className="flex-1 items-center justify-center bg-[#23272a]">
        <ActivityIndicator size="large" color="#7289da" />
      </View>
    );
  }

  if (!token) {
    // An invitation opened from a link, or a session that expired, comes back here after the login.
    // Closing the session on purpose does not leave a pending destination for the next login.
    const pending = signedOutByUser && !arrivedSignedOut ? null : destination;
    return <Redirect href={buildAuthHref(LOGIN_ROUTE, pending)} />;
  }

  return (
    <RealtimeProvider>
      {/* Next to the socket it listens to; it keeps counting on every screen of the stack. */}
      <UnreadProvider service={readStatesService} logger={console}>
        {/* Inside the unread state: saving a setting asks it to load again (SCRUM-78). */}
        <NotificationSettingsProvider service={notificationSettingsService} logger={console}>
          <VoiceProvider>
            {/* Watches the touches to tell when the user is idle (SCRUM-27); it needs the socket's context. */}
            <ActivityBoundary>
              {/* On top of every screen with a session, like the web: a transfer waits wherever the user is. */}
              <IncomingTransferBanner />
              <IncidentBanner />
              <Stack
                screenOptions={{
                  headerStyle: { backgroundColor: '#2f3136' },
                  headerTintColor: '#ffffff',
                  headerTitleStyle: { fontWeight: 'bold' },
                  contentStyle: { backgroundColor: '#23272a' },
                }}
              >
                <Stack.Screen
                  name="index"
                  options={() => ({
                    title: 'Discordia',
                    headerRight: () => <ProfileButton user={user as User} />
                  })}
                />
                <Stack.Screen name="join" options={{ title: 'Unirse a servidor' }} />
                <Stack.Screen name="invite/[code]" options={{ title: 'Invitación' }} />
                <Stack.Screen name="server/[serverId]/index" options={{ title: '' }} />
                <Stack.Screen name="server/[serverId]/channel/[channelId]" options={{ title: '' }} />
                <Stack.Screen name="server/[serverId]/reports" options={{ title: 'Reportes' }} />
                <Stack.Screen name="server/[serverId]/audit-log" options={{ title: 'Registro de auditoría' }} />
              </Stack>
              <VoiceBar />
            </ActivityBoundary>
          </VoiceProvider>
        </NotificationSettingsProvider>
      </UnreadProvider>
    </RealtimeProvider>
  );
}
