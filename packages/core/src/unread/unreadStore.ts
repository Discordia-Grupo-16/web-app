import type { ChannelUnread, MentionFrame, MessageCreatedFrame, NotificationLevel, ReadState } from '@discordia/api';
import { highlightOf } from '../notifications/highlight';

export interface ChannelUnreadEntry {
    serverId: string;
    lastMessageId: string;
    lastMessageAt: string;
    lastReadMessageId: string | null;
    lastReadAt: string | null;
    /**
     * What the server said, kept up to date by the events. It is not derived from the two positions
     * because a message of the user's own is the last one and still does not count as unread.
     */
    unread: boolean;
    /** Unread messages that mention the user (SCRUM-47). Back to 0 when the channel is read. */
    mentionCount: number;
    /**
     * Up to which message the server already counted the mentions: the last message of the answer it
     * came from. A `mention` frame at or before it is already in `mentionCount`. Absent when the
     * channel was not in an answer.
     */
    mentionsCountedThrough?: { at: string; id: string };
    /** The messages whose `mention` frame was already counted, so a repeated frame does not add again. */
    mentionedIds?: string[];
    /**
     * The level `chat` resolved for the channel (SCRUM-78). Only an answer brings it: absent for a
     * channel that got its first message after the last load, until the next one.
     */
    notificationLevel?: NotificationLevel;
}

export interface UnreadState {
    byChannel: Record<string, ChannelUnreadEntry>;
}

export type UnreadAction =
    | { type: 'loaded'; items: ChannelUnread[] }
    /**
     * `suppress` is true when the channel is open and visible: the message is seen as it arrives, so
     * it must not light the indicator for the instant before the read is reported.
     */
    | { type: 'messageCreated'; frame: MessageCreatedFrame; me: string; suppress: boolean }
    | { type: 'readStateUpdated'; states: ReadState[] }
    /** `suppress` is as in `messageCreated`: a mention in the channel the user is looking at is seen. */
    | { type: 'mention'; frame: MentionFrame; me: string; suppress: boolean }
    | { type: 'reset' };

export const initialUnreadState: UnreadState = { byChannel: {} };

/** The server stops counting here, and the indicators show "99+" from 100. */
export const MAX_MENTION_COUNT = 100;

/**
 * Orders two positions of a channel by (date, id), the same tuple the server uses
 * (`ReadState.Advances`). The dates are compared as instants and never as text: Go leaves out the
 * trailing zeros of the decimals, so `12:00:00Z` and `12:00:00.5Z` do not sort as strings. The id
 * only breaks ties, since UUID v4 carry no order.
 */
export const comparePositions = (a: { at: string; id: string }, b: { at: string; id: string }): number => {
    const byDate = Date.parse(a.at) - Date.parse(b.at);
    if (byDate !== 0 && !Number.isNaN(byDate)) return byDate < 0 ? -1 : 1;
    if (a.id === b.id) return 0;
    return a.id < b.id ? -1 : 1;
};

const lastOf = (e: ChannelUnreadEntry) => ({ at: e.lastMessageAt, id: e.lastMessageId });

const readOf = (e: { lastReadAt: string | null; lastReadMessageId: string | null }) =>
    e.lastReadAt !== null && e.lastReadMessageId !== null
        ? { at: e.lastReadAt, id: e.lastReadMessageId }
        : null;

/** True when what was read reaches the last message of the channel. */
const caughtUp = (e: ChannelUnreadEntry): boolean => {
    const read = readOf(e);
    return read !== null && comparePositions(read, lastOf(e)) >= 0;
};

/** The later of two read positions. Reads only move forward. */
const laterRead = <T extends { lastReadAt: string | null; lastReadMessageId: string | null }>(a: T, b: T): T => {
    const pa = readOf(a);
    const pb = readOf(b);
    if (pa === null) return b;
    if (pb === null) return a;
    return comparePositions(pb, pa) > 0 ? b : a;
};

const fromServer = (item: ChannelUnread): ChannelUnreadEntry => ({
    serverId: item.serverId,
    lastMessageId: item.lastMessageId,
    lastMessageAt: item.lastMessageAt,
    lastReadMessageId: item.lastReadMessageId,
    lastReadAt: item.lastReadAt,
    unread: item.unread,
    mentionCount: item.mentionCount,
    mentionsCountedThrough: { at: item.lastMessageAt, id: item.lastMessageId },
    notificationLevel: item.notificationLevel,
});

/** A channel the user caught up with has nothing pending: no longer unread, and no mentions. */
const asRead = (entry: ChannelUnreadEntry): ChannelUnreadEntry => ({
    ...entry,
    unread: false,
    mentionCount: 0,
    mentionedIds: [],
});

const withRead = (entry: ChannelUnreadEntry, read: ChannelUnreadEntry): ChannelUnreadEntry => {
    const merged = { ...entry, lastReadMessageId: read.lastReadMessageId, lastReadAt: read.lastReadAt };
    return caughtUp(merged) ? asRead(merged) : merged;
};

export const unreadReducer = (state: UnreadState, action: UnreadAction): UnreadState => {
    switch (action.type) {
        case 'loaded': {
            // The answer reflects the moment the server built it. An event that arrived while the
            // request was in flight can be newer, so each side contributes what is later, never
            // the whole snapshot over it. A channel that the answer does not list is dropped: the
            // user no longer sees it.
            const byChannel: Record<string, ChannelUnreadEntry> = {};
            for (const item of action.items) {
                const served = fromServer(item);
                const local = state.byChannel[item.channelId];
                if (!local) {
                    byChannel[item.channelId] = served;
                    continue;
                }
                const localIsNewer = comparePositions(lastOf(local), lastOf(served)) > 0;
                // The level is the answer's even when the messages are not: no event carries one.
                const base = localIsNewer ? { ...local, notificationLevel: served.notificationLevel } : served;
                byChannel[item.channelId] = withRead(base, laterRead(local, served));
            }
            return { byChannel };
        }

        case 'messageCreated': {
            const { frame, me, suppress } = action;
            const position = { at: frame.createdAt, id: frame.messageId };
            const current = state.byChannel[frame.channelId];
            // Out of order, repeated, or already known (resync after a reconnection): not newer.
            if (current && comparePositions(position, lastOf(current)) <= 0) return state;

            const mine = frame.authorId === me;
            const next: ChannelUnreadEntry = {
                ...current,
                serverId: frame.serverId,
                mentionCount: current?.mentionCount ?? 0,
                lastMessageId: frame.messageId,
                lastMessageAt: frame.createdAt,
                lastReadMessageId: current?.lastReadMessageId ?? null,
                lastReadAt: current?.lastReadAt ?? null,
                unread: current?.unread ?? false,
            };
            if (mine) {
                // What the user writes is read: another device must not show it as news.
                next.lastReadMessageId = frame.messageId;
                next.lastReadAt = frame.createdAt;
                return { byChannel: { ...state.byChannel, [frame.channelId]: asRead(next) } };
            }
            if (!suppress) next.unread = true;
            return { byChannel: { ...state.byChannel, [frame.channelId]: next } };
        }

        case 'mention': {
            const { frame, me, suppress } = action;
            // With @everyone the author gets the notice too. And what the user is looking at is seen.
            if (frame.authorId === me || suppress) return state;
            const current = state.byChannel[frame.channelId];
            const position = { at: frame.createdAt, id: frame.messageId };
            if (current) {
                if (current.mentionedIds?.includes(frame.messageId)) return state;
                // Already in the count the server gave, or already read: a late or repeated frame.
                const counted = current.mentionsCountedThrough;
                if (counted && comparePositions(position, counted) <= 0) return state;
                const read = readOf(current);
                if (read && comparePositions(position, read) <= 0) return state;
            }
            // The notice comes after its message.created, but if it ever came first it still says
            // that message exists: it becomes the last one, and that message.created is then old news.
            const newer = !current || comparePositions(position, lastOf(current)) > 0;
            const next: ChannelUnreadEntry = {
                ...current,
                serverId: frame.serverId,
                lastMessageId: newer ? frame.messageId : current.lastMessageId,
                lastMessageAt: newer ? frame.createdAt : current.lastMessageAt,
                lastReadMessageId: current?.lastReadMessageId ?? null,
                lastReadAt: current?.lastReadAt ?? null,
                unread: true,
                mentionCount: Math.min((current?.mentionCount ?? 0) + 1, MAX_MENTION_COUNT),
                mentionedIds: [...(current?.mentionedIds ?? []), frame.messageId],
            };
            return { byChannel: { ...state.byChannel, [frame.channelId]: next } };
        }

        case 'readStateUpdated': {
            let byChannel = state.byChannel;
            for (const read of action.states) {
                const current = byChannel[read.channelId];
                // A channel the answer did not list: the read is the only position known, which is
                // a lower bound for the last message. A later message will then compare correctly.
                const base: ChannelUnreadEntry = current ?? {
                    serverId: read.serverId,
                    lastMessageId: read.lastReadMessageId,
                    lastMessageAt: read.lastReadAt,
                    lastReadMessageId: null,
                    lastReadAt: null,
                    unread: false,
                    mentionCount: 0,
                };
                const incoming = { ...base, lastReadMessageId: read.lastReadMessageId, lastReadAt: read.lastReadAt };
                const next = withRead(base, laterRead(base, incoming));
                if (next.lastReadMessageId === base.lastReadMessageId && next.unread === base.unread && current) continue;
                byChannel = { ...byChannel, [read.channelId]: next };
            }
            return byChannel === state.byChannel ? state : { byChannel };
        }

        case 'reset':
            return initialUnreadState;
    }
};

export const isChannelUnread = (state: UnreadState, channelId: string): boolean =>
    state.byChannel[channelId]?.unread ?? false;

/** A server is unread when any of its channels is. */
export const isServerUnread = (state: UnreadState, serverId: string): boolean =>
    Object.values(state.byChannel).some((entry) => entry.serverId === serverId && entry.unread);

export const channelMentionCount = (state: UnreadState, channelId: string): number => {
    const entry = state.byChannel[channelId];
    return entry?.unread ? entry.mentionCount : 0;
};

export const serverMentionCount = (state: UnreadState, serverId: string): number =>
    Object.values(state.byChannel).reduce(
        (total, entry) => (entry.serverId === serverId && entry.unread ? total + entry.mentionCount : total),
        0,
    );

/** True while some channel is unread: it is what the "mark everything as read" action looks at. */
export const hasAnyUnread = (state: UnreadState): boolean =>
    Object.values(state.byChannel).some((entry) => entry.unread);

/** What a channel or a server shows (SCRUM-47 and SCRUM-78). */
export interface UnreadIndicator {
    /** Still counts with any level: silencing does not mark anything as read (CA1 of SCRUM-77). */
    unread: boolean;
    /**
     * The mentions to show: those of a channel whose level highlights them, so a channel in `none`
     * (or whose level is not known yet) shows 0. For a server, the sum of its channels.
     */
    mentionCount: number;
    /** The red mark: the number, or a dot when `mentionCount` is 0 (level `all`). */
    highlight: boolean;
}

const NO_INDICATOR: UnreadIndicator = { unread: false, mentionCount: 0, highlight: false };

const indicatorOf = (entry: ChannelUnreadEntry | undefined): UnreadIndicator => {
    if (!entry) return NO_INDICATOR;
    const level = entry.notificationLevel;
    const mentionCount = entry.unread ? entry.mentionCount : 0;
    return {
        unread: entry.unread,
        mentionCount: level === 'mentions' || level === 'all' ? mentionCount : 0,
        highlight: highlightOf({ level, unread: entry.unread, mentionCount }) === 'highlight',
    };
};

export const channelIndicator = (state: UnreadState, channelId: string): UnreadIndicator =>
    indicatorOf(state.byChannel[channelId]);

/** A server is unread when any of its channels is, and highlighted when any of its channels is. */
export const serverIndicator = (state: UnreadState, serverId: string): UnreadIndicator =>
    Object.values(state.byChannel).reduce<UnreadIndicator>((total, entry) => {
        if (entry.serverId !== serverId) return total;
        const channel = indicatorOf(entry);
        return {
            unread: total.unread || channel.unread,
            mentionCount: total.mentionCount + channel.mentionCount,
            highlight: total.highlight || channel.highlight,
        };
    }, NO_INDICATOR);
