import type { ReactionDto } from '../messages/types';
import type { VoiceRosterParticipant } from '../voice/types';
import type { MessageAttachment } from '../messages/types';
import type { PresenceStatus } from '../presence/types';

export interface MessageSendFrame {
    type: 'message.send';
    channelId: string;
    content: string;
    clientMessageId: string;
    attachments?: MessageAttachment[];
}

export interface MessageAckFrame {
    type: 'message.ack';
    clientMessageId: string;
    messageId: string;
    createdAt: string;
}

export interface MessageCreatedFrame {
    type: 'message.created';
    messageId: string;
    channelId: string;
    serverId: string;
    authorId: string;
    content: string;
    createdAt: string;
    clientMessageId: string;
    attachments?: MessageAttachment[];
}

/**
 * A message was edited (SCRUM-44). It carries the data, not just a notice: the message belongs to
 * `chat`, so there is no other service to ask. The client applies it only if `editedAt` is newer
 * than the one it has, so a repeated or crossed frame never takes an edit back.
 */
export interface MessageUpdatedFrame {
    type: 'message.updated';
    messageId: string;
    channelId: string;
    serverId: string;
    authorId: string;
    content: string;
    editedAt: string;
}

/**
 * A message was deleted (SCRUM-45). It carries no content: the text of a deleted message never
 * leaves `chat` again. A delete cannot be undone, so a repeated or late frame only removes what
 * was already gone.
 */
export interface MessageDeletedFrame {
    type: 'message.deleted';
    messageId: string;
    channelId: string;
    serverId: string;
    deletedAt: string;
}

/**
 * The reactions of a message changed (SCRUM-49). It carries the whole list, not a delta, so applying
 * it twice changes nothing. The client applies it only if `reactionsVersion` is greater than the one
 * the message already has: a repeated frame, or one that arrives after a newer state, is ignored.
 */
export interface MessageReactionsFrame {
    type: 'message.reactions';
    messageId: string;
    channelId: string;
    serverId: string;
    reactions: ReactionDto[];
    reactionsVersion: number;
}

/**
 * What a client has to fetch again (ADR-0017). The set is open: the server may add values, and a
 * client ignores the ones it does not know, so `resources` is typed as plain strings.
 */
export type InvalidateResource =
    | 'servers'
    | 'server'
    | 'channels'
    | 'permissions'
    | 'members'
    | 'bans'
    | 'roles'
    | 'profile'
    | 'ownershipTransfers';

/**
 * Something the client has loaded went stale. It carries no data: the client asks again over HTTP,
 * because the source is `community` or `identity`, not `chat`. A repeated or out-of-order notice
 * only costs a refetch.
 */
export interface InvalidateFrame {
    type: 'invalidate';
    /** Absent when the resources are not a server's (`servers`, `profile`). */
    serverId?: string;
    resources: string[];
    /** Whose profile changed. Present only when a profile is the cause. */
    userId?: string;
}

/**
 * Who is connected to a voice channel changed (SCRUM-54, ADR-0017). Unlike `invalidate` it carries
 * the data, because it is `chat`'s own: the whole list, not a delta. An empty `participants` means
 * the channel is empty. Apply it only if `syncedAt` is newer than the one already held for the channel.
 */
export interface VoiceParticipantsUpdatedFrame {
    type: 'voice-participants.updated';
    serverId: string;
    channelId: string;
    participants: VoiceRosterParticipant[];
    syncedAt: string;
}

export interface ReadStateEntry {
    channelId: string;
    serverId: string;
    lastReadMessageId: string;
    lastReadAt: string;
}

/**
 * The user read something in another session. Unlike `invalidate` it carries the data: the read
 * state belongs to `chat`, so there is no other service to ask. It also reaches the session that
 * made the request, and applying it twice changes nothing because a read state only moves forward.
 */
export interface ReadStateUpdatedFrame {
    type: 'read-state.updated';
    userId: string;
    states: ReadStateEntry[];
}

/**
 * The activity status of someone who shares a server with the user changed (SCRUM-27). It carries the
 * data. Apply it only if `updatedAt` is newer than the one held for that user. It may arrive more
 * than once, one per server in common.
 */
export interface PresenceFrame {
    type: 'presence';
    userId: string;
    status: PresenceStatus;
    updatedAt: string;
}

/**
 * Sent by the client: the user stopped interacting, or came back. It counts for the connection that
 * sends it, and a new connection starts as active. It has no answer.
 */
export interface PresenceActivityFrame {
    type: 'presence.activity';
    idle: boolean;
}

export type RealtimeErrorCode =
    | 'CHANNEL_NOT_FOUND'
    | 'FORBIDDEN'
    | 'EMPTY_MESSAGE'
    | 'MESSAGE_TOO_LONG'
    | 'INTERNAL_ERROR';

export interface ErrorFrame {
    type: 'error';
    error: {
        code: RealtimeErrorCode;
        message: string;
        correlationId: string;
        details?: { maxLength?: number };
    };
}

export type ServerFrame =
    | MessageAckFrame
    | MessageCreatedFrame
    | MessageUpdatedFrame
    | MessageDeletedFrame
    | MessageReactionsFrame
    | InvalidateFrame
    | ReadStateUpdatedFrame
    | VoiceParticipantsUpdatedFrame
    | PresenceFrame
    | ErrorFrame;
