import { useState } from 'react';
import { Text, TouchableOpacity } from 'react-native';
import {
  INHERIT_LEVEL_LABEL,
  NOTIFICATION_LEVEL_LABELS,
  useChannelNotificationSetting,
  useServerNotificationSetting,
} from '@discordia/core';
import { NotificationSettingsSheet } from './NotificationSettingsSheet';

// A row like the other actions of the server screen. The crossed bell says it is muted without opening it.
export function ServerNotificationButton({ serverId, serverName }: { serverId: string; serverName: string }) {
  const setting = useServerNotificationSetting(serverId);
  const [open, setOpen] = useState(false);
  return (
    <>
      <TouchableOpacity
        accessibilityRole="button"
        accessibilityLabel="Notificaciones del servidor"
        onPress={() => setOpen(true)}
        className="bg-[#2c2f33] py-3 rounded-xl items-center border border-[#72767d] mt-4"
      >
        <Text className="text-[#dcddde] font-bold">
          {setting.muted ? '🔕 Notificaciones (silenciado)' : '🔔 Notificaciones'}
        </Text>
      </TouchableOpacity>
      {open && (
        <NotificationSettingsSheet
          title={`Notificaciones de ${serverName}`}
          setting={setting}
          onClose={() => setOpen(false)}
        />
      )}
    </>
  );
}

interface ChannelNotificationButtonProps {
  channelId: string;
  serverId: string;
  channelName: string;
}

// The bell of the header of a text channel.
export function ChannelNotificationButton({ channelId, serverId, channelName }: ChannelNotificationButtonProps) {
  const setting = useChannelNotificationSetting(channelId, serverId);
  const [open, setOpen] = useState(false);
  return (
    <>
      <TouchableOpacity
        accessibilityRole="button"
        accessibilityLabel="Notificaciones del canal"
        onPress={() => setOpen(true)}
        className="px-2 py-1"
      >
        <Text className="text-lg">{setting.silenced ? '🔕' : '🔔'}</Text>
      </TouchableOpacity>
      {open && (
        <NotificationSettingsSheet
          title={`Notificaciones de #${channelName}`}
          setting={setting}
          inheritLabel={`${INHERIT_LEVEL_LABEL} (${NOTIFICATION_LEVEL_LABELS[setting.serverLevel]})`}
          note={
            setting.serverMuted
              ? 'El servidor está silenciado: ningún canal se destaca hasta que lo reactives.'
              : undefined
          }
          onClose={() => setOpen(false)}
        />
      )}
    </>
  );
}
