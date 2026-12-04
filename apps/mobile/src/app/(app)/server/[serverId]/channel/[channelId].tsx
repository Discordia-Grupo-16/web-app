import { useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Alert, View } from 'react-native';
import { useLocalSearchParams, useNavigation, useRouter } from 'expo-router';
import type { Channel } from '@discordia/api';
import { NONE, UNAVAILABLE_USER_NAME, canJoinVoice, usePublicProfiles, type ChatMessage } from '@discordia/core';
import { ChannelScreen, type MessageReportContext } from '@/features/chat';
import { ChannelNotificationButton } from '@/features/notifications';
import { useMembers } from '@/features/members';
import { ReportSheet } from '@/features/reports';
import { useRoles } from '@/features/roles';
import { VoiceChannelScreen } from '@/features/voice';
import { reportSource, serversService } from '@/shared/api';
import { useLiveRefresh } from '@/shared/hooks/useLiveRefresh';
import { newClientId } from '@/shared/ids/newClientId';

interface Reporting {
  message: ChatMessage;
  context: MessageReportContext;
}

// Mounted only while reporting, so the author's profile is asked for only then.
function MessageReportSheet({ reporting, onClose }: { reporting: Reporting; onClose: () => void }) {
  const { message, context } = reporting;
  const profile = usePublicProfiles([message.authorId]).get(message.authorId);
  // For the role mentions in the reported message.
  const { roles } = useRoles(message.serverId);
  return (
    <ReportSheet
      source={reportSource}
      target={{
        type: 'message',
        serverId: message.serverId,
        channelId: message.channelId,
        messageId: message.messageId,
        authorId: message.authorId,
        content: message.content,
        attachments: message.attachments,
        createdAt: message.createdAt,
        editedAt: message.editedAt ?? null,
      }}
      targetName={profile?.name ?? UNAVAILABLE_USER_NAME}
      serverName={context.serverName}
      newClientReportId={newClientId}
      onClose={onClose}
      onAccessLost={context.onAccessLost}
      roles={roles}
    />
  );
}

type ChannelParams = { serverId: string; channelId: string; name?: string; type?: Channel['type'] };
type ChannelInfo = Pick<Channel, 'name' | 'type'>;

// The chat with who can be mentioned in it (SCRUM-47), and the bell of its notifications in the header
// (SCRUM-78). They are composed here and not in the chat because a feature does not import another one.
function TextChannel({
  serverId,
  channelId,
  name,
  onReportMessage,
}: {
  serverId: string;
  channelId: string;
  name: string;
  onReportMessage: (message: ChatMessage, context: MessageReportContext) => void;
}) {
  const { members } = useMembers(serverId);
  const { roles } = useRoles(serverId);
  // Memoized: the chat sets the header again whenever this changes.
  const bell = useMemo(
    () => <ChannelNotificationButton channelId={channelId} serverId={serverId} channelName={name} />,
    [channelId, serverId, name],
  );
  return <ChannelScreen members={members} roles={roles} headerAccessory={bell} onReportMessage={onReportMessage} />;
}

// The channel screen: the chat or the call, depending on the channel type the channel list passes.
export default function ChannelRoute() {
  const { serverId, channelId, name, type } = useLocalSearchParams<ChannelParams>();
  const navigation = useNavigation();
  const router = useRouter();
  const [channel, setChannel] = useState<ChannelInfo | null>(name && type ? { name, type } : null);
  // The voice call needs the server permissions; null while unknown. The chat loads its own.
  const [permissions, setPermissions] = useState<number | null>(null);
  const goneRef = useRef(false);
  const [reporting, setReporting] = useState<Reporting | null>(null);
  const isText = channel?.type === 'text';

  useEffect(() => {
    if (isText) return;
    // The server comes even when the type came in the params: `my_permissions` comes with it.
    let cancelled = false;
    serversService.getServer(serverId)
      .then((server) => {
        if (cancelled) return;
        const found = server.channels.find((ch) => ch.id === channelId);
        if (!found) throw new Error('channel not found');
        setChannel({ name: found.name, type: found.type });
        setPermissions(server.my_permissions ?? NONE);
      })
      .catch(() => {
        if (cancelled) return;
        Alert.alert('Error', 'No se pudo cargar el canal.');
        router.back();
      });
    return () => {
      cancelled = true;
    };
  }, [isText, serverId, channelId, router]);

  // Losing CONNECT takes "Unirse" away without a reload. A deleted channel cuts the call by itself.
  useLiveRefresh({
    resources: ['server', 'channels', 'permissions'],
    serverId,
    refresh: () => {
      if (channel?.type !== 'voice') return;
      serversService.getServer(serverId)
        .then((server) => setPermissions(server.my_permissions ?? NONE))
        .catch(console.error);
    },
  });
  useLiveRefresh({
    resources: ['servers'],
    serverId,
    refresh: () => {
      if (goneRef.current) return;
      serversService.getServers()
        .then(servers => {
          if (goneRef.current || servers.some(server => server.id === serverId)) return;
          goneRef.current = true;
          Alert.alert('Servidor no disponible', 'Este servidor fue eliminado o suspendido.');
          if (router.canDismiss()) router.dismissAll();
          else router.back();
        })
        .catch(() => undefined);
    },
  });

  useEffect(() => {
    if (channel?.type === 'voice') navigation.setOptions({ title: `🔊 ${channel.name}` });
  }, [channel, navigation]);

  if (channel?.type === 'text') {
    return (
      <>
        <TextChannel
          serverId={serverId}
          channelId={channelId}
          name={channel.name}
          onReportMessage={(message, context) => setReporting({ message, context })}
        />
        {reporting && <MessageReportSheet reporting={reporting} onClose={() => setReporting(null)} />}
      </>
    );
  }

  if (channel === null || permissions === null) {
    return (
      <View className="flex-1 items-center justify-center bg-[#23272a]">
        <ActivityIndicator size="large" color="#7289da" />
      </View>
    );
  }

  return (
    <VoiceChannelScreen
      channel={{ id: channelId, serverId, name: channel.name }}
      canJoin={canJoinVoice(permissions)}
    />
  );
}
