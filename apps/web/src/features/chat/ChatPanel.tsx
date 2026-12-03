import { useMemo } from 'react';
import type { Role, ServerMember } from '@discordia/api';
import { splitMentions, useAuth, useChannelMessages, useMentionDirectory, type ChatMessage } from '@discordia/core';
import { messagesService } from '@/shared/api';
import { ConnectionBanner } from './ConnectionBanner';
import { MessageComposer } from './MessageComposer';
import { MessageList } from './MessageList';

interface ChatPanelProps {
    channelId: string;
    channelName: string;
    topic: string | null;
    canSendMessages: boolean;
    /** Until when a moderator's mute lasts, if it is on: the composer says so (SCRUM-71). */
    mutedUntil?: string | null;
    /** MANAGE_MESSAGES, resolved by `community`. The backend checks it too: this only shows the option. */
    canManageMessages: boolean;
    /** ADD_REACTIONS, resolved by `community`. The backend checks it too: this only shows the option. */
    canAddReactions: boolean;
    /** Opens the report dialog for someone else's message: the route owns the dialog. */
    onReportMessage?: (message: ChatMessage) => void;
    /** MENTION_EVERYONE: roles and `@everyone` are suggested only with it (SCRUM-47). */
    canMentionEveryone?: boolean;
    /** The members and roles of the server: who can be mentioned, and the names of the marks. */
    members?: ServerMember[];
    roles?: Role[];
}

const NO_MEMBERS: ServerMember[] = [];
const NO_ROLES: Role[] = [];

export const ChatPanel = ({
    channelId,
    channelName,
    topic,
    canSendMessages,
    mutedUntil = null,
    canManageMessages,
    canAddReactions,
    onReportMessage,
    canMentionEveryone = false,
    members = NO_MEMBERS,
    roles = NO_ROLES,
}: ChatPanelProps) => {
    const { user } = useAuth();
    const {
        messages, pending, status, maxLength,
        send, retry, discard, editMessage, deleteMessage, setReaction,
        historyLoaded, historyError, retryHistory,
        hasMore, loadingMore, loadMoreError, loadMore,
        rejected, clearRejected,
    } = useChannelMessages(channelId);

    // A message can mention someone who is no longer a member: their name is asked for too.
    const mentionedIds = useMemo(
        () => [
            ...new Set(
                messages.flatMap((m) => splitMentions(m.content, m.mentions).flatMap((s) => (s.kind === 'user' ? [s.id] : []))),
            ),
        ],
        [messages],
    );
    const mentionDirectory = useMentionDirectory(members, roles, user, mentionedIds);

    // The caller keys this panel by channelId, so switching channels remounts it and resets
    // scroll position and the unsent draft. Keys here would be duplicated between siblings.
    return (
        <div className="flex-1 min-h-0 flex flex-col">
            <ConnectionBanner status={status} />
            <MessageList
                channelName={channelName}
                topic={topic}
                messages={messages}
                pending={pending}
                currentUser={user}
                canRetry={status === 'open'}
                onRetry={retry}
                onDiscard={discard}
                historyLoaded={historyLoaded}
                historyError={historyError}
                onRetryHistory={retryHistory}
                hasMore={hasMore}
                loadingMore={loadingMore}
                loadMoreError={loadMoreError}
                onLoadMore={loadMore}
                onRetryLoadMore={loadMore}
                canEditOwn={canSendMessages}
                maxLength={maxLength}
                onEdit={editMessage}
                canManageMessages={canManageMessages}
                onDelete={deleteMessage}
                canAddReactions={canAddReactions}
                onReact={setReaction}
                onReportMessage={onReportMessage}
                mentionDirectory={mentionDirectory}
                canMentionEveryone={canMentionEveryone}
            />
            <MessageComposer
                channelName={channelName}
                status={status}
                maxLength={maxLength}
                onSend={send}
                onUpload={messagesService.uploadAttachment}
                rejected={rejected}
                onRejectedHandled={clearRejected}
                canSendMessages={canSendMessages}
                mutedUntil={mutedUntil}
                mentionDirectory={mentionDirectory}
                canMentionEveryone={canMentionEveryone}
            />
        </div>
    );
};
