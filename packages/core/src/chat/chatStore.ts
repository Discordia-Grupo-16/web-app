import type { MentionsDto, MessageAckFrame, MessageAttachment, MessageCreatedFrame, ErrorFrame, ReactionDto, RealtimeErrorCode } from '@discordia/api';

export interface ChatMessage {
    messageId: string;
    clientMessageId: string;
    channelId: string;
    serverId: string;
    authorId: string;
    content: string;
    createdAt: string;
    /** Última edición (SCRUM-44), o null/ausente si nunca se editó. */
    editedAt?: string | null;
    attachments?: MessageAttachment[];
    /** Reactions (SCRUM-49), one entry per emoji. Absent in messages built before they existed. */
    reactions?: ReactionDto[];
    /** Orders the changes of `reactions`: absent counts as 0, the version of a message nobody reacted to. */
    reactionsVersion?: number;
    /** What `chat` resolved as mentions (SCRUM-47). Absent in messages built before they existed. */
    mentions?: MentionsDto;
}

export type PendingStatus = 'sending' | 'acked' | 'failed';

export type PendingErrorCode = RealtimeErrorCode | 'TIMEOUT' | 'DISCONNECTED';

export interface PendingMessage {
    clientMessageId: string;
    channelId: string;
    content: string;
    status: PendingStatus;
    errorCode?: PendingErrorCode;
    errorMessage?: string;
    correlationId?: string;
    attachments?: MessageAttachment[];
}

export interface ChannelHistoryMeta {
    loaded: boolean;
    hasMore: boolean;
    loadingMore: boolean;
    error: boolean;
    loadMoreError: boolean;
}

export interface ChatState {
    byChannel: Record<string, ChatMessage[]>;
    historyByChannel: Record<string, ChannelHistoryMeta>;
    seenMessageIds: Record<string, true>;
    pending: Record<string, PendingMessage>;
    pendingOrder: string[];
    awaitingResponse: string[];
}

export type ChatAction =
    | { type: 'sent'; clientMessageId: string; channelId: string; content: string; attachments?: MessageAttachment[] }
    | { type: 'resent'; clientMessageId: string }
    | { type: 'ack'; frame: MessageAckFrame }
    | { type: 'created'; frame: MessageCreatedFrame }
    /** `mentions` travels with the content it was resolved from: an edit recomputes them (SCRUM-47). */
    | { type: 'updated'; channelId: string; messageId: string; content: string; editedAt: string; mentions?: MentionsDto }
    | { type: 'deleted'; channelId: string; messageId: string }
    | { type: 'reactions'; channelId: string; messageId: string; reactions: ReactionDto[]; reactionsVersion: number }
    | { type: 'lastPageRefreshed'; channelId: string; messages: ChatMessage[] }
    | { type: 'error'; frame: ErrorFrame }
    | { type: 'timeout'; clientMessageId: string }
    | { type: 'sendFailed'; clientMessageId: string }
    | { type: 'connectionLost' }
    | { type: 'discard'; clientMessageId: string }
    | { type: 'historyLoaded'; channelId: string; messages: ChatMessage[]; hasMore: boolean }
    | { type: 'historyFailed'; channelId: string }
    | { type: 'historyRetry'; channelId: string }
    | { type: 'loadingMoreHistory'; channelId: string }
    | { type: 'moreHistoryLoaded'; channelId: string; messages: ChatMessage[]; hasMore: boolean }
    | { type: 'loadMoreFailed'; channelId: string }
    | { type: 'resyncLoaded'; channelId: string; messages: ChatMessage[] }
    | { type: 'historyReset'; channelId: string };

export const MAX_MESSAGES_PER_CHANNEL = 200;

export const initialChatState: ChatState = {
    byChannel: {},
    historyByChannel: {},
    seenMessageIds: {},
    pending: {},
    pendingOrder: [],
    awaitingResponse: [],
};

const without = (list: string[], id: string): string[] => list.filter((item) => item !== id);

const omit = <T>(record: Record<string, T>, key: string): Record<string, T> => {
    const rest = { ...record };
    delete rest[key];
    return rest;
};

// An edit is applied only if it is newer than the one the message already has, compared as instants
// (the dates are strings and trailing zeros are dropped, so they cannot be compared as text). A
// repeated frame, one crossed with a newer edit or one with an unreadable date leaves the message as is.
const isNewerEdit = (incoming: string, current: string | null | undefined): boolean => {
    if (current === null || current === undefined) return !Number.isNaN(Date.parse(incoming));
    return Date.parse(incoming) > Date.parse(current);
};

interface Edit {
    messageId: string;
    content: string;
    editedAt: string;
    mentions?: MentionsDto;
}

// Returns the same array when nothing changed so callers can tell whether to touch the state. The
// mentions go with the content, under the same editedAt rule: an older edit brings neither. An edit
// without them (an older chat) keeps the ones the message had.
const withEdits = (list: ChatMessage[], edits: ReadonlyArray<Edit>): ChatMessage[] => {
    let next = list;
    for (const edit of edits) {
        const index = next.findIndex((m) => m.messageId === edit.messageId);
        if (index === -1 || !isNewerEdit(edit.editedAt, next[index].editedAt)) continue;
        if (next === list) next = [...list];
        next[index] = {
            ...next[index],
            content: edit.content,
            editedAt: edit.editedAt,
            ...(edit.mentions ? { mentions: edit.mentions } : {}),
        };
    }
    return next;
};

interface ReactionsUpdate {
    messageId: string;
    reactions?: ReactionDto[];
    reactionsVersion?: number;
}

// Reactions are applied only with a greater version, never by arrival order: the answer to the PUT,
// the frame and a page of history can cross, and two changes in the same millisecond would tie on a
// date. An update without a version (a server from before SCRUM-49) leaves the message as is. Returns
// the same array when nothing changed, like withEdits.
const withReactions = (list: ChatMessage[], updates: ReadonlyArray<ReactionsUpdate>): ChatMessage[] => {
    let next = list;
    for (const update of updates) {
        if (typeof update.reactionsVersion !== 'number' || !Array.isArray(update.reactions)) continue;
        const index = next.findIndex((m) => m.messageId === update.messageId);
        if (index === -1 || update.reactionsVersion <= (next[index].reactionsVersion ?? 0)) continue;
        if (next === list) next = [...list];
        next[index] = { ...next[index], reactions: update.reactions, reactionsVersion: update.reactionsVersion };
    }
    return next;
};

// Orders two messages as the server does: by createdAt (as instants) and then by id.
const compareMessages = (a: ChatMessage, b: ChatMessage): number => {
    const diff = Date.parse(a.createdAt) - Date.parse(b.createdAt);
    if (diff !== 0) return diff;
    return a.messageId < b.messageId ? -1 : a.messageId > b.messageId ? 1 : 0;
};

// Moves a still-sending message to failed and takes it out of the response queue.
const failPending = (
    state: ChatState,
    clientMessageId: string,
    errorCode: PendingErrorCode,
    extra: Partial<PendingMessage> = {},
): ChatState => {
    const current = state.pending[clientMessageId];
    const awaitingResponse = without(state.awaitingResponse, clientMessageId);
    if (!current || current.status !== 'sending') return { ...state, awaitingResponse };
    return {
        ...state,
        pending: { ...state.pending, [clientMessageId]: { ...current, status: 'failed', errorCode, ...extra } },
        awaitingResponse,
    };
};

export const chatReducer = (state: ChatState, action: ChatAction): ChatState => {
    switch (action.type) {
        case 'sent': {
            const { clientMessageId, channelId, content, attachments } = action;
            return {
                ...state,
                pending: { ...state.pending, [clientMessageId]: { clientMessageId, channelId, content, status: 'sending', attachments } },
                pendingOrder: [...state.pendingOrder, clientMessageId],
                awaitingResponse: [...state.awaitingResponse, clientMessageId],
            };
        }

        case 'resent': {
            const current = state.pending[action.clientMessageId];
            if (!current || current.status !== 'failed') return state;
            // Same clientMessageId (idempotent resend), but it goes to the back of the response queue.
            return {
                ...state,
                pending: {
                    ...state.pending,
                    [action.clientMessageId]: {
                        clientMessageId: current.clientMessageId,
                        channelId: current.channelId,
                        content: current.content,
                        status: 'sending',
                        attachments: current.attachments,
                    },
                },
                awaitingResponse: [...without(state.awaitingResponse, action.clientMessageId), action.clientMessageId],
            };
        }

        case 'ack': {
            const id = action.frame.clientMessageId;
            const current = state.pending[id];
            const awaitingResponse = without(state.awaitingResponse, id);
            if (!current || current.status !== 'sending') {
                return awaitingResponse.length === state.awaitingResponse.length ? state : { ...state, awaitingResponse };
            }
            return {
                ...state,
                pending: { ...state.pending, [id]: { ...current, status: 'acked' } },
                awaitingResponse,
            };
        }

        case 'created': {
            const { frame } = action;
            if (state.seenMessageIds[frame.messageId]) return state;
            const message: ChatMessage = {
                messageId: frame.messageId,
                clientMessageId: frame.clientMessageId,
                channelId: frame.channelId,
                serverId: frame.serverId,
                authorId: frame.authorId,
                content: frame.content,
                createdAt: frame.createdAt,
                editedAt: null,
                attachments: frame.attachments,
                reactions: [],
                reactionsVersion: 0,
                mentions: frame.mentions,
            };
            const prev = state.byChannel[frame.channelId] ?? [];
            const appended = [...prev, message];
            const channelMessages = appended.length > MAX_MESSAGES_PER_CHANNEL
                ? appended.slice(-MAX_MESSAGES_PER_CHANNEL)
                : appended;
            const seen: Record<string, true> = { ...state.seenMessageIds, [frame.messageId]: true };
            if (appended.length > MAX_MESSAGES_PER_CHANNEL) {
                delete seen[appended[0].messageId];
            }
            const next: ChatState = {
                ...state,
                byChannel: { ...state.byChannel, [frame.channelId]: channelMessages },
                seenMessageIds: seen,
            };
            if (!state.pending[frame.clientMessageId]) return next;
            return {
                ...next,
                pending: omit(state.pending, frame.clientMessageId),
                pendingOrder: without(state.pendingOrder, frame.clientMessageId),
                awaitingResponse: without(state.awaitingResponse, frame.clientMessageId),
            };
        }

        case 'updated': {
            const list = state.byChannel[action.channelId];
            if (!list) return state;
            const next = withEdits(list, [action]);
            if (next === list) return state;
            return { ...state, byChannel: { ...state.byChannel, [action.channelId]: next } };
        }

        case 'reactions': {
            const list = state.byChannel[action.channelId];
            if (!list) return state;
            const next = withReactions(list, [action]);
            if (next === list) return state;
            return { ...state, byChannel: { ...state.byChannel, [action.channelId]: next } };
        }

        case 'deleted': {
            const list = state.byChannel[action.channelId];
            if (!list) return state;
            const next = list.filter((m) => m.messageId !== action.messageId);
            if (next.length === list.length) return state;
            // The id stays in seenMessageIds on purpose: a message.created that arrives late, crossed
            // with the delete, must not bring the message back.
            return { ...state, byChannel: { ...state.byChannel, [action.channelId]: next } };
        }

        case 'lastPageRefreshed': {
            const list = state.byChannel[action.channelId];
            if (!list || action.messages.length === 0) return state;
            // The page brings the edits the session missed while offline. New messages are not added
            // here: they arrive through the resync.
            const edits = action.messages.flatMap((m): Edit[] =>
                m.editedAt ? [{ messageId: m.messageId, content: m.content, editedAt: m.editedAt, mentions: m.mentions }] : [],
            );
            // Its reactions too: the frames that went by while offline are lost.
            const edited = withReactions(withEdits(list, edits), action.messages);
            // And it tells which ones were deleted: a stored message that falls inside the stretch
            // the page covers but is not in it was deleted meanwhile. One newer than the page may have
            // arrived after the request, so it is kept.
            const inPage = new Set(action.messages.map((m) => m.messageId));
            const first = action.messages[0];
            const last = action.messages[action.messages.length - 1];
            const kept = edited.filter(
                (m) => inPage.has(m.messageId) || compareMessages(m, first) < 0 || compareMessages(m, last) > 0,
            );
            if (edited === list && kept.length === list.length) return state;
            return { ...state, byChannel: { ...state.byChannel, [action.channelId]: kept } };
        }

        case 'error': {
            // ErrorFrame carries no clientMessageId. The server answers each message.send with exactly
            // one ack or error, in send order, so an error belongs to the head of the queue.
            const head = state.awaitingResponse[0];
            if (head === undefined) return state;
            const { code, message, correlationId } = action.frame.error;
            return failPending(state, head, code, { errorMessage: message, correlationId });
        }

        case 'timeout':
            return failPending(state, action.clientMessageId, 'TIMEOUT');

        case 'sendFailed':
            return failPending(state, action.clientMessageId, 'DISCONNECTED');

        case 'connectionLost': {
            // Replies from a dead socket never arrive; keeping the queue would shift the FIFO pairing
            // of later sends if a stale reply showed up.
            const pending: Record<string, PendingMessage> = {};
            for (const [id, message] of Object.entries(state.pending)) {
                pending[id] = message.status === 'sending' ? { ...message, status: 'failed', errorCode: 'DISCONNECTED' } : message;
            }
            return { ...state, pending, awaitingResponse: [] };
        }

        case 'discard':
            return {
                ...state,
                pending: omit(state.pending, action.clientMessageId),
                pendingOrder: without(state.pendingOrder, action.clientMessageId),
                awaitingResponse: without(state.awaitingResponse, action.clientMessageId),
            };

        case 'historyLoaded': {
            const { channelId, messages, hasMore } = action;
            const existing = state.byChannel[channelId] ?? [];
            const newMsgs = messages.filter((m) => !state.seenMessageIds[m.messageId]);
            const seen = { ...state.seenMessageIds };
            newMsgs.forEach((m) => { seen[m.messageId] = true; });
            // The messages already held stay, but take the page's reactions if they are newer: one that
            // arrived through message.created while the page was loading starts at version 0.
            const allMerged = withReactions([...newMsgs, ...existing], messages);
            const merged = allMerged.slice(-MAX_MESSAGES_PER_CHANNEL);
            const dropped = allMerged.length - merged.length;
            for (let i = 0; i < dropped; i++) {
                delete seen[allMerged[i].messageId];
            }
            return {
                ...state,
                byChannel: { ...state.byChannel, [channelId]: merged },
                historyByChannel: { ...state.historyByChannel, [channelId]: { loaded: true, hasMore, loadingMore: false, error: false, loadMoreError: false } },
                seenMessageIds: seen,
            };
        }

        case 'historyFailed':
            return {
                ...state,
                historyByChannel: {
                    ...state.historyByChannel,
                    [action.channelId]: { loaded: false, hasMore: false, loadingMore: false, error: true, loadMoreError: false },
                },
            };

        case 'historyRetry': {
            const current = state.historyByChannel[action.channelId];
            if (!current?.error) return state;
            return {
                ...state,
                historyByChannel: {
                    ...state.historyByChannel,
                    [action.channelId]: { ...current, error: false, loaded: false },
                },
            };
        }

        case 'loadingMoreHistory': {
            const current = state.historyByChannel[action.channelId];
            if (!current) return state;
            return {
                ...state,
                historyByChannel: { ...state.historyByChannel, [action.channelId]: { ...current, loadingMore: true, loadMoreError: false } },
            };
        }

        case 'moreHistoryLoaded': {
            const { channelId, messages, hasMore } = action;
            const existing = state.byChannel[channelId] ?? [];
            const newMsgs = messages.filter((m) => !state.seenMessageIds[m.messageId]);
            const seen = { ...state.seenMessageIds };
            newMsgs.forEach((m) => { seen[m.messageId] = true; });
            // Older messages prepended; no slice so newest messages are never discarded from seenMessageIds.
            const merged = withReactions([...newMsgs, ...existing], messages);
            return {
                ...state,
                byChannel: { ...state.byChannel, [channelId]: merged },
                historyByChannel: { ...state.historyByChannel, [channelId]: { loaded: true, hasMore, loadingMore: false, error: false, loadMoreError: false } },
                seenMessageIds: seen,
            };
        }

        case 'loadMoreFailed': {
            const current = state.historyByChannel[action.channelId];
            if (!current) return state;
            return {
                ...state,
                historyByChannel: {
                    ...state.historyByChannel,
                    [action.channelId]: { ...current, loadingMore: false, loadMoreError: true },
                },
            };
        }

        case 'resyncLoaded': {
            const { channelId, messages } = action;
            const existing = state.byChannel[channelId] ?? [];
            const newMsgs = messages.filter((m) => !state.seenMessageIds[m.messageId]);
            if (newMsgs.length === 0) {
                // Nothing new, but a message that came in through message.created may have reactions
                // whose frame was lost with the socket.
                const reacted = withReactions(existing, messages);
                if (reacted === existing) return state;
                return { ...state, byChannel: { ...state.byChannel, [channelId]: reacted } };
            }
            const seen = { ...state.seenMessageIds };
            newMsgs.forEach((m) => { seen[m.messageId] = true; });
            const sorted = withReactions([...existing, ...newMsgs], messages).sort((a, b) => {
                const diff = Date.parse(a.createdAt) - Date.parse(b.createdAt);
                return diff !== 0 ? diff : a.messageId < b.messageId ? -1 : 1;
            });
            const merged = sorted.slice(-MAX_MESSAGES_PER_CHANNEL);
            const dropped = sorted.length - merged.length;
            for (let i = 0; i < dropped; i++) {
                delete seen[sorted[i].messageId];
            }
            return {
                ...state,
                byChannel: { ...state.byChannel, [channelId]: merged },
                seenMessageIds: seen,
            };
        }

        case 'historyReset': {
            const { channelId } = action;
            const channelMessages = state.byChannel[channelId] ?? [];
            const seen = { ...state.seenMessageIds };
            channelMessages.forEach((m) => { delete seen[m.messageId]; });
            return {
                ...state,
                byChannel: { ...state.byChannel, [channelId]: [] },
                historyByChannel: {
                    ...state.historyByChannel,
                    [channelId]: { loaded: false, hasMore: false, loadingMore: false, error: false, loadMoreError: false },
                },
                seenMessageIds: seen,
            };
        }
    }
};
