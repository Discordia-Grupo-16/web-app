import { useCallback, useEffect, useMemo, useReducer, useRef, useState } from 'react';
import type { MessageAttachment, MessagesService, RealtimeClient } from '@discordia/api';
import { chatReducer, initialChatState, type ChatMessage } from './chatStore';
import { isRetryable, rejectionMessage } from './errorMessages';
import {
    DEFAULT_MAX_LENGTH,
    type RealtimeContextValue,
    type RealtimeStatus,
    type RejectedMessage,
} from './realtimeContext';

interface HistoryApiResponse {
    data: ChatMessage[];
    hasMore: boolean;
}

interface HttpClient {
    get<T>(url: string, config?: { params?: Record<string, string | undefined> }): Promise<{ data: T }>;
}

export interface Logger {
    error(...args: unknown[]): void;
}

const SEND_TIMEOUT_MS = 10_000;

export interface RealtimeControllerOptions {
    /** null when realtime is disabled (no WebSocket URL configured). */
    client: RealtimeClient | null;
    /** The socket is open while there is a token and closed when it goes away (logout). */
    token: string | null;
    /** Platform-specific: crypto.randomUUID is not available everywhere (insecure origins, Hermes). */
    newClientMessageId: () => string;
    /** Axios-compatible client for history and resync HTTP calls. */
    api: HttpClient;
    /** Edits, deletes and reacts to messages over HTTP (SCRUM-44, SCRUM-45 and SCRUM-49). */
    messagesService: Pick<MessagesService, 'editMessage' | 'deleteMessage' | 'addReaction' | 'removeReaction'>;
    /** Error reporter. Pass `console` from the platform provider. */
    logger: Logger;
}

export interface RealtimeController {
    value: RealtimeContextValue;
    /**
     * Closes the socket on purpose (e.g. the app went to the background). Until the next connect the
     * status reads 'connecting' instead of 'closed', so the banner does not flash "Desconectado.".
     */
    suspend: () => void;
}

// Everything the realtime providers share: the chat state, the per-message send timeouts and how
// server frames map to it. Each app wraps it in a provider that adds its own lifecycle (storage
// events on the web, AppState on mobile) and renders RealtimeContext with `value`.
export const useRealtimeController = ({
    client,
    token,
    newClientMessageId,
    api,
    messagesService,
    logger,
}: RealtimeControllerOptions): RealtimeController => {
    const [status, setStatus] = useState<RealtimeStatus>(() => (client ? client.getState() : 'disabled'));
    const [state, dispatch] = useReducer(chatReducer, initialChatState);
    const [maxLength, setMaxLength] = useState(DEFAULT_MAX_LENGTH);
    const [lastRejected, setLastRejected] = useState<RejectedMessage | null>(null);

    const stateRef = useRef(state);
    const maxLengthRef = useRef(maxLength);
    // ReturnType: in React Native the timer handle is not necessarily a number.
    const timers = useRef(new Map<string, ReturnType<typeof setTimeout>>());
    // True from suspend() until the socket reconnects (see suspend).
    const resuming = useRef(false);
    const reconnectHandlers = useRef(new Set<() => void>());
    // False until the socket opens once: the first open is not a "coming back".
    const hasOpened = useRef(false);
    const historyFetching = useRef(new Set<string>());
    const loadMoreFetching = useRef(new Set<string>());
    const syncAbortRef = useRef<AbortController | null>(null);
    // One request per message and emoji at a time: a double click would otherwise send PUT and PUT,
    // or a PUT and a DELETE that cross and leave the chip the other way round.
    const reactionsInFlight = useRef(new Map<string, Promise<void>>());
    const MAX_RESYNC_PAGES = 20;

    useEffect(() => {
        stateRef.current = state;
        maxLengthRef.current = maxLength;
    }, [state, maxLength]);

    const clearTimer = useCallback((clientMessageId: string | undefined) => {
        if (clientMessageId === undefined) return;
        const timer = timers.current.get(clientMessageId);
        if (timer === undefined) return;
        clearTimeout(timer);
        timers.current.delete(clientMessageId);
    }, []);

    const clearAllTimers = useCallback(() => {
        timers.current.forEach((timer) => clearTimeout(timer));
        timers.current.clear();
    }, []);

    // One socket per session. It is tied to the auth state instead of to each logout call site:
    // signOut() nulls the token, and the resulting redirect unmounts the provider (cleanup below).
    // Subscriptions are declared first so the initial 'connecting' state is not missed.
    useEffect(() => {
        if (!client) return;

        const offState = client.on('stateChange', (next) => {
            if (next !== 'closed') resuming.current = false;
            setStatus(resuming.current ? 'connecting' : next);
            if (next === 'reconnecting' || next === 'closed') {
                clearAllTimers();
                dispatch({ type: 'connectionLost' });
            }
            if (next === 'open') {
                if (hasOpened.current) {
                    for (const handler of reconnectHandlers.current) {
                        try {
                            handler();
                        } catch (err) {
                            logger.error('reconnect handler failed', err);
                        }
                    }
                }
                hasOpened.current = true;
                // Cancel any in-progress resync and start a fresh one.
                syncAbortRef.current?.abort();
                const abort = new AbortController();
                syncAbortRef.current = abort;
                for (const [channelId, hist] of Object.entries(stateRef.current.historyByChannel)) {
                    if (!hist.loaded) {
                        // Channel was reset (stale anchor) or aborted mid-reload; reload it now.
                        if (!hist.error && !historyFetching.current.has(channelId)) {
                            historyFetching.current.add(channelId);
                            (async () => {
                                try {
                                    const { data } = await api.get<HistoryApiResponse>(`/api/v1/channels/${channelId}/messages`);
                                    if (abort.signal.aborted) return;
                                    dispatch({ type: 'historyLoaded', channelId, messages: data.data, hasMore: data.hasMore });
                                } catch { /* keep existing state */ }
                                finally { historyFetching.current.delete(channelId); }
                            })();
                        }
                        continue;
                    }
                    const messages = stateRef.current.byChannel[channelId] ?? [];
                    const lastMsg = messages[messages.length - 1];
                    if (!lastMsg) {
                        // Channel loaded but empty: reload initial history to fill the gap.
                        if (!historyFetching.current.has(channelId)) {
                            historyFetching.current.add(channelId);
                            (async () => {
                                try {
                                    const { data } = await api.get<HistoryApiResponse>(`/api/v1/channels/${channelId}/messages`);
                                    if (abort.signal.aborted) return;
                                    dispatch({ type: 'historyLoaded', channelId, messages: data.data, hasMore: data.hasMore });
                                } catch { /* keep existing state */ }
                                finally { historyFetching.current.delete(channelId); }
                            })();
                        }
                        continue;
                    }
                    (async () => {
                        let afterId = lastMsg.messageId;
                        for (let page = 0; page < MAX_RESYNC_PAGES; page++) {
                            if (abort.signal.aborted) return;
                            let resp: HistoryApiResponse;
                            try {
                                const { data } = await api.get<HistoryApiResponse>(
                                    `/api/v1/channels/${channelId}/messages`,
                                    { params: { after: afterId } },
                                );
                                resp = data;
                            } catch (err: unknown) {
                                const httpStatus = (err as { response?: { status?: number } })?.response?.status;
                                if (httpStatus === 404 || httpStatus === 410) {
                                    if (abort.signal.aborted || historyFetching.current.has(channelId)) return;
                                    historyFetching.current.add(channelId);
                                    dispatch({ type: 'historyReset', channelId });
                                    try {
                                        const { data } = await api.get<HistoryApiResponse>(`/api/v1/channels/${channelId}/messages`);
                                        if (abort.signal.aborted) return;
                                        dispatch({ type: 'historyLoaded', channelId, messages: data.data, hasMore: data.hasMore });
                                    } catch (reloadErr) {
                                        logger.error('history reload after stale anchor failed', channelId, reloadErr);
                                    } finally {
                                        historyFetching.current.delete(channelId);
                                    }
                                } else {
                                    logger.error('resync channel failed', channelId, err);
                                }
                                return;
                            }
                            if (abort.signal.aborted) return;
                            if (resp.data.length > 0) {
                                dispatch({ type: 'resyncLoaded', channelId, messages: resp.data });
                            }
                            if (!resp.hasMore || resp.data.length === 0) {
                                // `after` brings what is new but not the edits or deletes of messages the
                                // session already had, so once it is up to date the last page is read
                                // again to merge its edits and drop what was deleted. A change older than
                                // that page is not seen until the user reloads that stretch.
                                try {
                                    const { data } = await api.get<HistoryApiResponse>(`/api/v1/channels/${channelId}/messages`);
                                    if (abort.signal.aborted) return;
                                    dispatch({ type: 'lastPageRefreshed', channelId, messages: data.data });
                                } catch (err) {
                                    logger.error('refresh last page failed', channelId, err);
                                }
                                return;
                            }
                            afterId = resp.data[resp.data.length - 1].messageId;
                        }
                        logger.error('resync reached max pages without exhausting messages', channelId, { maxPages: MAX_RESYNC_PAGES });
                    })();
                }
            }
        });
        const offAck = client.on('ack', (frame) => {
            clearTimer(frame.clientMessageId);
            dispatch({ type: 'ack', frame });
        });
        const offCreated = client.on('messageCreated', (frame) => {
            clearTimer(frame.clientMessageId);
            dispatch({ type: 'created', frame });
        });
        const offUpdated = client.on('messageUpdated', (frame) => {
            dispatch({
                type: 'updated',
                channelId: frame.channelId,
                messageId: frame.messageId,
                content: frame.content,
                editedAt: frame.editedAt,
                mentions: frame.mentions,
            });
        });
        const offDeleted = client.on('messageDeleted', (frame) => {
            dispatch({ type: 'deleted', channelId: frame.channelId, messageId: frame.messageId });
        });
        const offReactions = client.on('messageReactions', (frame) => {
            dispatch({
                type: 'reactions',
                channelId: frame.channelId,
                messageId: frame.messageId,
                reactions: frame.reactions,
                reactionsVersion: frame.reactionsVersion,
            });
        });
        const offError = client.on('errorFrame', (frame) => {
            const head = stateRef.current.awaitingResponse[0];
            clearTimer(head);
            const { code, details } = frame.error;
            const rejected = head === undefined ? undefined : stateRef.current.pending[head];

            if (rejected && (code === 'EMPTY_MESSAGE' || code === 'MESSAGE_TOO_LONG' || code === 'TOO_MANY_MENTIONS')) {
                // Nothing the user can retry: drop the pending and hand the text back to the composer.
                const limit = (code === 'MESSAGE_TOO_LONG' && details?.maxLength) || maxLengthRef.current;
                if (limit !== maxLengthRef.current) setMaxLength(limit);
                setLastRejected({
                    channelId: rejected.channelId,
                    content: rejected.content,
                    code,
                    message: rejectionMessage(code, limit),
                });
                dispatch({ type: 'discard', clientMessageId: rejected.clientMessageId });
                return;
            }
            dispatch({ type: 'error', frame });
        });

        return () => {
            offState();
            offAck();
            offCreated();
            offUpdated();
            offDeleted();
            offReactions();
            offError();
            syncAbortRef.current?.abort();
        };
    }, [client, clearTimer, clearAllTimers, logger]);

    // StrictMode runs this effect twice in dev: connect() is idempotent and works after disconnect().
    useEffect(() => {
        if (!client) return;
        if (!token) {
            client.disconnect();
            return;
        }
        client.connect();
        return () => client.disconnect();
    }, [client, token]);

    useEffect(() => clearAllTimers, [clearAllTimers]);

    const suspend = useCallback(() => {
        if (!client) return;
        resuming.current = true;
        client.disconnect();
    }, [client]);

    const transmit = useCallback(
        (clientMessageId: string, channelId: string, content: string, attachments?: MessageAttachment[]) => {
            try {
                if (!client) throw new Error('realtime disabled');
                client.sendMessage({ channelId, content, clientMessageId, attachments });
            } catch {
                // sendMessage throws when the socket is not open (a race with the disabled send button).
                dispatch({ type: 'sendFailed', clientMessageId });
                return;
            }
            clearTimer(clientMessageId);
            timers.current.set(
                clientMessageId,
                setTimeout(() => {
                    timers.current.delete(clientMessageId);
                    dispatch({ type: 'timeout', clientMessageId });
                }, SEND_TIMEOUT_MS),
            );
        },
        [client, clearTimer],
    );

    const send = useCallback(
        (channelId: string, content: string, attachments?: MessageAttachment[]) => {
            const clientMessageId = newClientMessageId();
            dispatch({ type: 'sent', clientMessageId, channelId, content, attachments });
            transmit(clientMessageId, channelId, content, attachments);
        },
        [transmit, newClientMessageId],
    );

    const retry = useCallback(
        (clientMessageId: string) => {
            const message = stateRef.current.pending[clientMessageId];
            if (!message || message.status !== 'failed' || !isRetryable(message.errorCode)) return;
            dispatch({ type: 'resent', clientMessageId });
            // Same clientMessageId: if the first attempt was actually persisted, the server answers with the existing ack.
            transmit(clientMessageId, message.channelId, message.content, message.attachments);
        },
        [transmit],
    );

    const discard = useCallback(
        (clientMessageId: string) => {
            clearTimer(clientMessageId);
            dispatch({ type: 'discard', clientMessageId });
        },
        [clearTimer],
    );

    const clearRejected = useCallback(() => setLastRejected(null), []);

    // The answer is applied without waiting for the frame: the author sees the edit at once, and
    // the frame that follows is ignored because its editedAt is not newer. The error goes to the
    // caller, which knows where to show it.
    const editMessage = useCallback<RealtimeContextValue['editMessage']>(
        async (channelId, messageId, content) => {
            const message = await messagesService.editMessage(channelId, messageId, content);
            // No editedAt means the content was already that one: nothing changed.
            if (message.editedAt) {
                dispatch({
                    type: 'updated',
                    channelId: message.channelId,
                    messageId: message.messageId,
                    content: message.content,
                    editedAt: message.editedAt,
                    mentions: message.mentions,
                });
            }
        },
        [messagesService],
    );

    // Removed from the list as soon as the server confirms, without waiting for the frame, which then
    // finds nothing to remove. The error goes to the caller.
    const deleteMessage = useCallback<RealtimeContextValue['deleteMessage']>(
        async (channelId, messageId) => {
            await messagesService.deleteMessage(channelId, messageId);
            dispatch({ type: 'deleted', channelId, messageId });
        },
        [messagesService],
    );

    // No optimistic update: the answer already carries the state with its version, so it is applied
    // as is and the frame that follows is ignored for not being newer. A guessed state would have no
    // version to compare and would need a rollback.
    const setReaction = useCallback<RealtimeContextValue['setReaction']>(
        (channelId, messageId, emoji, reacted) => {
            const key = `${messageId}:${emoji}`;
            const inFlight = reactionsInFlight.current.get(key);
            if (inFlight) return inFlight;
            const request = (async () => {
                try {
                    const result = reacted
                        ? await messagesService.addReaction(channelId, messageId, emoji)
                        : await messagesService.removeReaction(channelId, messageId, emoji);
                    dispatch({
                        type: 'reactions',
                        channelId,
                        messageId: result.messageId,
                        reactions: result.reactions,
                        reactionsVersion: result.reactionsVersion,
                    });
                } finally {
                    reactionsInFlight.current.delete(key);
                }
            })();
            reactionsInFlight.current.set(key, request);
            return request;
        },
        [messagesService],
    );

    const loadHistory = useCallback(async (channelId: string) => {
        if (stateRef.current.historyByChannel[channelId]?.loaded) return;
        if (historyFetching.current.has(channelId)) return;
        historyFetching.current.add(channelId);
        try {
            const { data } = await api.get<HistoryApiResponse>(`/api/v1/channels/${channelId}/messages`);
            dispatch({ type: 'historyLoaded', channelId, messages: data.data, hasMore: data.hasMore });
        } catch (err) {
            logger.error('loadHistory failed', channelId, err);
            dispatch({ type: 'historyFailed', channelId });
        } finally {
            historyFetching.current.delete(channelId);
        }
    }, [api, logger]);

    const retryHistory = useCallback((channelId: string) => {
        dispatch({ type: 'historyRetry', channelId });
        historyFetching.current.delete(channelId);
        loadHistory(channelId);
    }, [loadHistory]);

    const loadMoreHistory = useCallback(async (channelId: string, beforeId: string) => {
        const hist = stateRef.current.historyByChannel[channelId];
        if (!hist?.hasMore || hist.loadingMore) return;
        if (loadMoreFetching.current.has(channelId)) return;
        loadMoreFetching.current.add(channelId);
        dispatch({ type: 'loadingMoreHistory', channelId });
        try {
            const { data } = await api.get<HistoryApiResponse>(`/api/v1/channels/${channelId}/messages`, {
                params: { before: beforeId },
            });
            dispatch({ type: 'moreHistoryLoaded', channelId, messages: data.data, hasMore: data.hasMore });
        } catch (err: unknown) {
            const httpStatus = (err as { response?: { status?: number } })?.response?.status;
            if (httpStatus === 404) {
                dispatch({ type: 'historyReset', channelId });
                try {
                    const { data } = await api.get<HistoryApiResponse>(`/api/v1/channels/${channelId}/messages`);
                    dispatch({ type: 'historyLoaded', channelId, messages: data.data, hasMore: data.hasMore });
                } catch (reloadErr) {
                    logger.error('loadMoreHistory 404 reload failed', channelId, reloadErr);
                }
                return;
            }
            logger.error('loadMoreHistory failed', channelId, err);
            dispatch({ type: 'loadMoreFailed', channelId });
        } finally {
            loadMoreFetching.current.delete(channelId);
        }
    }, [api, logger]);

    const onInvalidate = useCallback<RealtimeContextValue['onInvalidate']>(
        (handler) => (client ? client.on('invalidate', handler) : () => {}),
        [client],
    );

    const onVoiceParticipants = useCallback<RealtimeContextValue['onVoiceParticipants']>(
        (handler) => (client ? client.on('voiceParticipants', handler) : () => {}),
        [client],
    );

    const onPresence = useCallback<RealtimeContextValue['onPresence']>(
        (handler) => (client ? client.on('presence', handler) : () => {}),
        [client],
    );

    const sendActivity = useCallback<RealtimeContextValue['sendActivity']>(
        (idle) => client?.sendActivity(idle),
        [client],
    );

    const onMessageCreated = useCallback<RealtimeContextValue['onMessageCreated']>(
        (handler) => (client ? client.on('messageCreated', handler) : () => {}),
        [client],
    );

    const onReadStateUpdated = useCallback<RealtimeContextValue['onReadStateUpdated']>(
        (handler) => (client ? client.on('readStateUpdated', handler) : () => {}),
        [client],
    );

    const onMention = useCallback<RealtimeContextValue['onMention']>(
        (handler) => (client ? client.on('mention', handler) : () => {}),
        [client],
    );

    const onNotificationSettingsUpdated = useCallback<RealtimeContextValue['onNotificationSettingsUpdated']>(
        (handler) => (client ? client.on('notificationSettingsUpdated', handler) : () => {}),
        [client],
    );

    const onReconnect = useCallback<RealtimeContextValue['onReconnect']>((handler) => {
        reconnectHandlers.current.add(handler);
        return () => {
            reconnectHandlers.current.delete(handler);
        };
    }, []);

    const value = useMemo<RealtimeContextValue>(
        () => ({
            status, state, maxLength, send, retry, discard, lastRejected, clearRejected, editMessage, deleteMessage,
            setReaction, loadHistory, retryHistory, loadMoreHistory, onInvalidate, onMessageCreated, onReadStateUpdated,
            onMention, onNotificationSettingsUpdated, onVoiceParticipants, onPresence, sendActivity, onReconnect,
        }),
        [
            status, state, maxLength, send, retry, discard, lastRejected, clearRejected, editMessage, deleteMessage,
            setReaction, loadHistory, retryHistory, loadMoreHistory, onInvalidate, onMessageCreated, onReadStateUpdated,
            onMention, onNotificationSettingsUpdated, onVoiceParticipants, onPresence, sendActivity, onReconnect,
        ],
    );

    return { value, suspend };
};
