import type { MentionsDto, MessageAttachment, ReactionDto } from '../messages/types';
import type { NotificationSetting } from '../notificationSettings/types';
import type { VoiceRosterParticipant } from '../voice/types';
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
    /** What the server resolved, so the author's own copy is highlighted like everyone else's (SCRUM-47). */
    mentions: MentionsDto;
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
    /** SCRUM-47. The client fills in the empty value when an older `chat` leaves it out. */
    mentions: MentionsDto;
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
    /**
     * Recomputed with the author's permissions at the time of the edit (SCRUM-47). An edit never
     * notifies anyone: there is no `mention` frame for it, only the new list.
     */
    mentions: MentionsDto;
}

/**
 * Someone mentioned the user in a new message (SCRUM-47): the live "highlighted notification". It
 * comes after the `message.created`, carries no content, and an edit never produces one. With
 * `@everyone` it reaches every member who can see the channel, the author included, so the client
 * drops its own. A repeated frame must not count twice: the client counts distinct `messageId`s.
 */
export interface MentionFrame {
    type: 'mention';
    messageId: string;
    channelId: string;
    serverId: string;
    authorId: string;
    createdAt: string;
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
    | 'ownershipTransfers'
    // The pending reports of a server and their counter. Only its moderators get it (ADR-0021).
    | 'reports'
    // The moderation audit log of a server. Only whoever has VIEW_AUDIT_LOG gets it.
    | 'auditLog';
    | 'incidents';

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

/**
 * One of the user's notification settings changed, in this or another session (SCRUM-77, SCRUM-78).
 * Like `read-state.updated` it carries the data, because the settings are `chat`'s own. A `DELETE`
 * arrives as a setting with `level: null` and `muted: false`, which is the default. The client
 * applies it only if `updatedAt` is newer than the one it has for that scope, and then asks
 * `GET /users/me/unread` again, which brings the resolved `notificationLevel` of each channel.
 */
export interface NotificationSettingsUpdatedFrame {
    type: 'notification-settings.updated';
    setting: NotificationSetting;
}

export type RealtimeErrorCode =
    | 'CHANNEL_NOT_FOUND'
    | 'FORBIDDEN'
    | 'BANNED_WORD'
    | 'MUTED'
    | 'EMPTY_MESSAGE'
    | 'MESSAGE_TOO_LONG'
    /** More than 20 users or 5 roles mentioned in one message (SCRUM-47). Nothing was saved. */
    | 'TOO_MANY_MENTIONS'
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
    | MentionFrame
    | InvalidateFrame
    | ReadStateUpdatedFrame
    | NotificationSettingsUpdatedFrame
    | VoiceParticipantsUpdatedFrame
    | PresenceFrame
    | ErrorFrame;
