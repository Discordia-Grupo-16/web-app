import { useCallback, useContext, useEffect, useMemo, useReducer, useRef, useState } from 'react';
import type { NotificationScope, NotificationSetting, NotificationSettingsService } from '@discordia/api';
import { RealtimeContext } from '../chat/realtimeContext';
import type { Logger } from '../chat/useRealtimeController';
import { UnreadContext } from '../unread/unreadContext';
import { ACCESS_RELOAD_GROUP_MS, ACCESS_RESOURCES } from '../unread/useUnreadController';
import type { NotificationSettingsContextValue } from './notificationSettingsContext';
import {
    initialNotificationSettingsState,
    notificationSettingsReducer,
    resetOf,
    scopeKey,
} from './settingsStore';

export type NotificationSettingsClient = Pick<
    NotificationSettingsService,
    | 'listNotificationSettings'
    | 'putServerNotificationSetting'
    | 'deleteServerNotificationSetting'
    | 'putChannelNotificationSetting'
    | 'deleteChannelNotificationSetting'
>;

export interface NotificationSettingsControllerOptions {
    service: NotificationSettingsClient;
    /** null while there is no session: nothing is loaded and what was loaded is dropped. */
    userId: string | null;
    logger: Logger;
}

/**
 * Keeps the user's notification settings (SCRUM-77, SCRUM-78): loads them, applies the frames of the
 * other sessions, and saves what the user picks. It only holds what the user chose; the level that
 * holds in each channel is `chat`'s, and comes with the unread state.
 */
export const useNotificationSettingsController = ({
    service,
    userId,
    logger,
}: NotificationSettingsControllerOptions): NotificationSettingsContextValue => {
    const realtime = useContext(RealtimeContext);
    const subscribeSettings = realtime?.onNotificationSettingsUpdated;
    const subscribeReconnects = realtime?.onReconnect;
    const subscribeInvalidates = realtime?.onInvalidate;
    const reloadUnread = useContext(UnreadContext)?.reload;

    const [state, dispatch] = useReducer(notificationSettingsReducer, initialNotificationSettingsState);
    const [pending, setPending] = useState<Record<string, true>>({});

    const stateRef = useRef(state);
    const userRef = useRef(userId);
    const inFlight = useRef(new Map<string, Promise<void>>());
    const loadSeq = useRef(0);
    const reloadTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
    const reloadUnreadRef = useRef(reloadUnread);
    useEffect(() => {
        stateRef.current = state;
    }, [state]);
    useEffect(() => {
        reloadUnreadRef.current = reloadUnread;
    }, [reloadUnread]);
    useEffect(() => {
        userRef.current = userId;
    }, [userId]);

    const load = useCallback(async () => {
        const seq = ++loadSeq.current;
        dispatch({ type: 'loadStarted' });
        try {
            const items = await service.listNotificationSettings();
            // Only the latest request counts: an older answer can be behind the state.
            if (seq === loadSeq.current) dispatch({ type: 'loaded', items });
        } catch (err) {
            logger.error('load notification settings failed', err);
        }
    }, [service, logger]);

    useEffect(() => {
        if (!userId) {
            loadSeq.current++;
            dispatch({ type: 'reset' });
            return;
        }
        void load();
        return () => {
            loadSeq.current++;
        };
    }, [userId, load]);

    useEffect(() => {
        if (!userId || !subscribeSettings) return;
        return subscribeSettings((frame) => dispatch({ type: 'updated', setting: frame.setting }));
    }, [userId, subscribeSettings]);

    // The frames that went by while the socket was down are lost.
    useEffect(() => {
        if (!userId || !subscribeReconnects) return;
        return subscribeReconnects(() => void load());
    }, [userId, subscribeReconnects, load]);

    // chat deletes the settings of a server the user leaves, without a frame (decision 7 of the plan).
    // Leaving and joining again each send the user a `servers` notice: loading again then is what
    // keeps a server the user comes back to from showing a silence that no longer exists.
    useEffect(() => {
        if (!userId || !subscribeInvalidates) return;
        const off = subscribeInvalidates((frame) => {
            if (!frame.resources.some((resource) => ACCESS_RESOURCES.includes(resource))) return;
            if (reloadTimer.current !== null) return;
            reloadTimer.current = setTimeout(() => {
                reloadTimer.current = null;
                void load();
            }, ACCESS_RELOAD_GROUP_MS);
        });
        return () => {
            off();
            if (reloadTimer.current !== null) {
                clearTimeout(reloadTimer.current);
                reloadTimer.current = null;
            }
        };
    }, [userId, subscribeInvalidates, load]);

    // One request per scope. `send` resolves with what to apply, or null when there is nothing.
    const run = useCallback((key: string, send: () => Promise<NotificationSetting | null>): Promise<void> => {
        const current = inFlight.current.get(key);
        if (current) return current;
        const owner = userRef.current;
        setPending((p) => ({ ...p, [key]: true }));
        const request = (async () => {
            try {
                const setting = await send();
                // An answer that arrives after the session ended belongs to no one.
                if (userRef.current !== owner) return;
                if (setting) dispatch({ type: 'updated', setting });
                // The levels of the channels changed, and the frame that would say so can be lost if
                // chat fails to publish it. Asking here too costs nothing: the frame usually arrives
                // within the same grouping window, and both become one request.
                reloadUnreadRef.current?.();
            } finally {
                inFlight.current.delete(key);
                setPending((p) => {
                    const next = { ...p };
                    delete next[key];
                    return next;
                });
            }
        })();
        inFlight.current.set(key, request);
        return request;
    }, []);

    const save = useCallback(
        (scopeType: NotificationScope, scopeId: string, put: () => Promise<NotificationSetting>) =>
            run(scopeKey(scopeType, scopeId), put),
        [run],
    );

    const remove = useCallback(
        (scopeType: NotificationScope, scopeId: string, del: () => Promise<void>) => {
            const key = scopeKey(scopeType, scopeId);
            return run(key, async () => {
                // Read before sending: a later save from another session may arrive while the request
                // is on its way, and the reset must not be dated after it.
                const removed = stateRef.current.byScope[key];
                await del();
                return removed ? resetOf(removed) : null;
            });
        },
        [run],
    );

    const setServer = useCallback<NotificationSettingsContextValue['setServer']>(
        (serverId, request) => save('server', serverId, () => service.putServerNotificationSetting(serverId, request)),
        [save, service],
    );
    const setChannel = useCallback<NotificationSettingsContextValue['setChannel']>(
        (channelId, request) =>
            save('channel', channelId, () => service.putChannelNotificationSetting(channelId, request)),
        [save, service],
    );
    const resetServer = useCallback<NotificationSettingsContextValue['resetServer']>(
        (serverId) => remove('server', serverId, () => service.deleteServerNotificationSetting(serverId)),
        [remove, service],
    );
    const resetChannel = useCallback<NotificationSettingsContextValue['resetChannel']>(
        (channelId) => remove('channel', channelId, () => service.deleteChannelNotificationSetting(channelId)),
        [remove, service],
    );

    return useMemo(
        () => ({ state, pending, setServer, setChannel, resetServer, resetChannel }),
        [state, pending, setServer, setChannel, resetServer, resetChannel],
    );
};
