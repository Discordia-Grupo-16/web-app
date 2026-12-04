import { useState } from 'react';
import { Bell, BellOff } from 'lucide-react';
import {
    INHERIT_LEVEL_LABEL,
    NOTIFICATION_LEVEL_LABELS,
    useChannelNotificationSetting,
    useServerNotificationSetting,
} from '@discordia/core';
import { NotificationSettingsDialog } from './NotificationSettingsDialog';

interface BellButtonProps {
    label: string;
    silenced: boolean;
    onClick: () => void;
}

// The crossed bell says the server or the channel is muted without opening anything.
const BellButton = ({ label, silenced, onClick }: BellButtonProps) => {
    const Icon = silenced ? BellOff : Bell;
    return (
        <button
            onClick={onClick}
            title={label}
            aria-label={label}
            className="transition-colors shrink-0"
            style={{ color: silenced ? '#ed4245' : '#99aab5' }}
        >
            <Icon size={16} />
        </button>
    );
};

export const ServerNotificationButton = ({ serverId, serverName }: { serverId: string; serverName: string }) => {
    const setting = useServerNotificationSetting(serverId);
    const [open, setOpen] = useState(false);
    return (
        <>
            <BellButton label="Notificaciones del servidor" silenced={setting.muted} onClick={() => setOpen(true)} />
            {open && (
                <NotificationSettingsDialog
                    title={`Notificaciones de ${serverName}`}
                    setting={setting}
                    onClose={() => setOpen(false)}
                />
            )}
        </>
    );
};

interface ChannelNotificationButtonProps {
    channelId: string;
    serverId: string;
    channelName: string;
}

export const ChannelNotificationButton = ({ channelId, serverId, channelName }: ChannelNotificationButtonProps) => {
    const setting = useChannelNotificationSetting(channelId, serverId);
    const [open, setOpen] = useState(false);
    return (
        <>
            <BellButton label="Notificaciones del canal" silenced={setting.silenced} onClick={() => setOpen(true)} />
            {open && (
                <NotificationSettingsDialog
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
};
