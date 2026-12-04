import { useEffect, useRef, useState, type ReactNode } from 'react';
import { View, ActivityIndicator, Alert, Pressable, Text } from 'react-native';
import { useLocalSearchParams, useNavigation, useRouter } from 'expo-router';
import {
  ADD_REACTIONS,
  MANAGE_MESSAGES,
  MENTION_EVERYONE,
  NONE,
  SEND_MESSAGES,
  hasPermission,
  useMarkChannelRead,
  useMuteStatus,
  type ChatMessage,
} from '@discordia/core';
import { serversService } from '@/shared/api';
import { isGoneError } from '@discordia/api';
import type { Role, ServerMember } from '@discordia/api';
import { ChatScreen } from '../components/ChatScreen';
import { SearchScreen } from '../components/SearchScreen';
import { useLiveRefresh } from '@/shared/hooks/useLiveRefresh';
import { useScreenVisible } from '@/shared/hooks/useScreenVisible';

/** What the route needs to report a message: the server's name and a way to read it again. */
export interface MessageReportContext {
  serverName: string;
  /** A report refused with 403: the caller lost the server or the channel. */
  onAccessLost: () => void;
}

interface ChannelScreenProps {
  /** Who can be mentioned and what each mark is called (SCRUM-47). Loaded by the route. */
  members?: ServerMember[];
  roles?: Role[];
  /**
   * Drawn in the header before the search button. The header has a single `headerRight`, so whatever
   * the route adds there (the notification bell, SCRUM-78) has to come through here: set on its own,
   * one would replace the other.
   */
  headerAccessory?: ReactNode;
  /** Opens the report sheet for someone else's message. A feature does not import another one. */
  onReportMessage?: (message: ChatMessage, context: MessageReportContext) => void;
}

export function ChannelScreen({ members, roles, headerAccessory, onReportMessage }: ChannelScreenProps = {}) {
  const { serverId, channelId, name } = useLocalSearchParams<{ serverId: string; channelId: string; name?: string }>();
  const navigation = useNavigation();
  const router = useRouter();
  const [channelName, setChannelName] = useState<string | null>(name ?? null);
  // null while unknown. The chat is not drawn until it is: a composer that appears usable and
  // then blocks itself looks broken, and the web does not do that either.
  const [permissions, setPermissions] = useState<number | null>(null);
  // A moderator's mute (SCRUM-71), from the same getServer as the permissions. Nothing arrives
  // when it ends, so the hook turns it off by itself.
  const [myMutedUntil, setMyMutedUntil] = useState<string | null>(null);
  const mute = useMuteStatus(myMutedUntil);
  const [searchOpen, setSearchOpen] = useState(false);
  const [serverName, setServerName] = useState('');
  const goneRef = useRef(false);

  useEffect(() => {
    if (channelName !== null) {
      navigation.setOptions({
        title: `#${channelName}`,
        headerRight: () => (
          <View style={{ flexDirection: 'row', alignItems: 'center' }}>
            {headerAccessory}
            <Pressable
              onPress={() => setSearchOpen(o => !o)}
              style={{ marginRight: 8, padding: 4 }}
              accessibilityLabel={searchOpen ? 'Cerrar búsqueda' : 'Buscar mensajes'}
            >
              <Text style={{ color: '#b9bbbe', fontSize: 18 }}>{searchOpen ? '✕' : '🔍'}</Text>
            </Pressable>
          </View>
        ),
      });
    }
  }, [channelName, navigation, searchOpen, headerAccessory]);

  // The server is fetched even when the name came in the params, because `my_permissions` comes
  // with it and decides whether the composer is usable.
  useEffect(() => {
    let cancelled = false;
    serversService.getServer(serverId)
      .then((server) => {
        if (cancelled) return;
        const channel = server.channels.find((ch) => ch.id === channelId);
        if (!channel) throw new Error('channel not found');
        setChannelName(channel.name);
        setServerName(server.name);
        setPermissions(server.my_permissions ?? NONE);
        setMyMutedUntil(server.my_muted_until ?? null);
      })
      .catch(() => {
        if (cancelled) return;
        Alert.alert('Error', 'No se pudo cargar el canal.');
        router.back();
      });
    return () => {
      cancelled = true;
    };
  }, [serverId, channelId, router]);

  // The channel (or its whole server) was deleted from another client: leave the chat. This also
  // refreshes the permissions, so losing SEND_MESSAGES blocks the composer without a reload.
  const leave = (message: string, toServerList: boolean) => {
    if (goneRef.current) return;
    goneRef.current = true;
    Alert.alert(toServerList ? 'Servidor no disponible' : 'Canal no disponible', message);
    if (toServerList && router.canDismiss()) router.dismissAll();
    else router.back();
  };
  const refresh = () => {
    if (goneRef.current) return;
    serversService.getServer(serverId)
      .then((server) => {
        if (!server.channels.some((ch) => ch.id === channelId)) {
          leave('Este canal fue eliminado.', false);
          return;
        }
        setPermissions(server.my_permissions ?? NONE);
        setMyMutedUntil(server.my_muted_until ?? null);
      })
      .catch((err) => {
        if (isGoneError(err)) leave('Este servidor fue eliminado o ya no sos miembro.', true);
      });
  };
  useLiveRefresh({ resources: ['server', 'channels', 'permissions'], serverId, refresh });
  useLiveRefresh({
    resources: ['servers'],
    serverId,
    refresh: () => {
      if (goneRef.current) return;
      serversService.getServers()
        .then(servers => {
          if (!goneRef.current && !servers.some(server => server.id === serverId)) {
            leave('Este servidor fue eliminado o suspendido.', true);
          }
        })
        .catch(console.error);
    },
  });

  // Reading is what the user does with a text channel in front of them. The mobile app only opens
  // text channels here, and a screen underneath another one, or the app in the background, does
  // not read what arrives.
  const visible = useScreenVisible();
  useMarkChannelRead(channelId, visible);

  if (channelName === null || permissions === null) {
    return (
      <View className="flex-1 items-center justify-center bg-[#23272a]">
        <ActivityIndicator size="large" color="#7289da" />
      </View>
    );
  }

  if (searchOpen) {
    return (
      <SearchScreen
        serverId={serverId}
        onClose={() => setSearchOpen(false)}
        members={members}
        roles={roles}
      />
    );
  }

  return (
    <ChatScreen
      channelId={channelId}
      channelName={channelName}
      canSendMessages={hasPermission(permissions, SEND_MESSAGES) && !mute.muted}
      mutedUntil={mute.until}
      canManageMessages={hasPermission(permissions, MANAGE_MESSAGES)}
      canAddReactions={hasPermission(permissions, ADD_REACTIONS)}
      canMentionEveryone={hasPermission(permissions, MENTION_EVERYONE)}
      members={members}
      roles={roles}
      onReportMessage={
        onReportMessage ? (message) => onReportMessage(message, { serverName, onAccessLost: refresh }) : undefined
      }
    />
  );
}
