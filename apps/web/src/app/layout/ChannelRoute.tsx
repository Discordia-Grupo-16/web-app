import { useState } from 'react';
import { useParams } from 'react-router-dom';
import { Hash, Search, Volume2 } from 'lucide-react';
import type { Role } from '@discordia/api';
import {
    ADD_REACTIONS,
    MANAGE_MESSAGES,
    MENTION_EVERYONE,
    NONE,
    SEND_MESSAGES,
    UNAVAILABLE_USER_NAME,
    canJoinVoice,
    hasPermission,
    useMarkChannelRead,
    useMuteStatus,
    usePublicProfiles,
    type ChatMessage,
} from '@discordia/core';
import { ChatPanel, SearchPanel } from '@/features/chat';
import { ChannelNotificationButton } from '@/features/notifications';
import { useMembers } from '@/features/members';
import { ReportDialog } from '@/features/reports';
import { useRoles } from '@/features/roles';
import { useCurrentServer } from '@/features/servers';
import { VoiceChannelPanel } from '@/features/voice';
import { reportSource } from '@/shared/api';
import { newClientId } from '@/shared/ids/newClientId';
import { useTabVisible } from '@/shared/hooks/useTabVisible';

interface MessageReportDialogProps {
    message: ChatMessage;
    serverName: string;
    roles: Role[];
    onClose: () => void;
    onAccessLost: () => void;
}

// Mounted only while reporting, so the author's profile is asked for only then.
const MessageReportDialog = ({ message, serverName, roles, onClose, onAccessLost }: MessageReportDialogProps) => {
    const profile = usePublicProfiles([message.authorId]).get(message.authorId);
    return (
        <ReportDialog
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
            serverName={serverName}
            newClientReportId={newClientId}
            onClose={onClose}
            onAccessLost={onAccessLost}
            roles={roles}
        />
    );
};

// The channel screen: the header, and the chat or the voice panel depending on the channel type.
export const ChannelRoute = () => {
    const { serverId, channelId } = useParams();
    const [searchOpen, setSearchOpen] = useState(false);
    const [reporting, setReporting] = useState<ChatMessage | null>(null);
    // The whole server and not just the channel: `my_permissions` comes with it, and it is what
    // decides whether the composer is usable. It is the one the side panel already loaded, so a
    // change in permissions costs a single request and reaches both at once.
    const { server, reload: reloadServer } = useCurrentServer();

    const channel = server?.channels.find(c => c.id === channelId) ?? null;

    // A moderator's mute (SCRUM-71). Nothing arrives when it ends, so the hook turns it off by itself.
    const mute = useMuteStatus(server?.my_muted_until ?? null);

    // Reading is what the user does with a text channel in front of them: a voice channel has no
    // messages, and a hidden tab does not read what arrives.
    const tabVisible = useTabVisible();
    useMarkChannelRead(channel?.id ?? '', tabVisible && channel?.type === 'text');

    // Who can be mentioned and what each mark is called (SCRUM-47). The side panel loads the same
    // two lists; sharing them would mean lifting that state, which is left for another change. Here
    // they do not reload between channels of the same server, only when the server changes.
    const { members } = useMembers(serverId);
    const { roles } = useRoles(serverId);

    // Until the new channel loads, don't keep rendering the previous one.
    if (!channel) return null;

    const isVoice = channel.type === 'voice';

    return (
        <div className="flex flex-col h-full w-full">
            <div
                className="flex items-center gap-3 px-4 py-3 shrink-0"
                style={{ borderBottom: '1px solid #202225' }}
            >
                {isVoice
                    ? <Volume2 size={20} style={{ color: '#8e9297', flexShrink: 0 }} />
                    : <Hash size={20} style={{ color: '#8e9297', flexShrink: 0 }} />
                }
                <div className="min-w-0 flex-1">
                    <span className="font-bold text-sm text-white">{channel.name}</span>
                    {channel.topic && (
                        <p className="text-xs truncate mt-0.5" style={{ color: '#99aab5' }}>
                            {channel.topic}
                        </p>
                    )}
                </div>
                {/* Only text channels have messages to be notified of (chat answers 400 for the others), or to search. */}
                {!isVoice && (
                    <div className="ml-auto flex items-center gap-1">
                        <ChannelNotificationButton channelId={channel.id} serverId={channel.server_id} channelName={channel.name} />
                        <button
                            type="button"
                            onClick={() => setSearchOpen(o => !o)}
                            aria-label={searchOpen ? 'Cerrar búsqueda' : 'Buscar mensajes'}
                            className="shrink-0 flex items-center justify-center w-8 h-8 rounded hover:bg-black/10"
                        >
                            <Search size={18} style={{ color: searchOpen ? '#fff' : '#8e9297' }} />
                        </button>
                    </div>
                )}
            </div>

            {isVoice ? (
                <VoiceChannelPanel
                    key={channel.id}
                    channel={{ id: channel.id, serverId: channel.server_id, name: channel.name }}
                    canJoin={canJoinVoice(server?.my_permissions ?? NONE)}
                />
            ) : searchOpen ? (
                <SearchPanel
                    key={channel.id}
                    serverId={channel.server_id}
                    onClose={() => setSearchOpen(false)}
                    members={members}
                    roles={roles}
                />
            ) : (
                <ChatPanel
                    key={channel.id}
                    channelId={channel.id}
                    channelName={channel.name}
                    topic={channel.topic}
                    canSendMessages={hasPermission(server?.my_permissions ?? NONE, SEND_MESSAGES) && !mute.muted}
                    mutedUntil={mute.until}
                    canManageMessages={hasPermission(server?.my_permissions ?? NONE, MANAGE_MESSAGES)}
                    canAddReactions={hasPermission(server?.my_permissions ?? NONE, ADD_REACTIONS)}
                    canMentionEveryone={hasPermission(server?.my_permissions ?? NONE, MENTION_EVERYONE)}
                    members={members}
                    roles={roles}
                    onReportMessage={setReporting}
                />
            )}
            {reporting && (
                <MessageReportDialog
                    message={reporting}
                    serverName={server?.name ?? ''}
                    roles={roles}
                    onClose={() => setReporting(null)}
                    onAccessLost={reloadServer}
                />
            )}
        </div>
    );
};
