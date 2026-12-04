import { useCallback, useContext } from 'react';
import type { NotificationLevel, NotificationSettingRequest } from '@discordia/api';
import { NotificationSettingsContext } from './notificationSettingsContext';
import {
    choiceOf,
    initialNotificationSettingsState,
    isCustomChoice,
    scopeKey,
    serverLevelOf,
    type ScopeChoice,
} from './settingsStore';

/** What the selector of a server shows and does. */
export interface ScopeNotificationSetting extends ScopeChoice {
    /** Differs from the default: "Restablecer" has something to do. */
    custom: boolean;
    /** A request for this scope is on its way. */
    pending: boolean;
    set: (request: NotificationSettingRequest) => Promise<void>;
    reset: () => Promise<void>;
}

/** What the selector of a channel shows and does, and how the channel is shown in the list. */
export interface ChannelNotificationSetting extends ScopeNotificationSetting {
    /** What "Igual que el servidor" means right now. */
    serverLevel: NotificationLevel;
    serverMuted: boolean;
    /** The channel or its server is muted: its name is dimmed, with the crossed bell. */
    silenced: boolean;
}

const missingProvider = () => Promise.reject(new Error('NotificationSettingsProvider is not mounted'));

/** The setting of a server. Without a provider it reads as the default, and saving rejects. */
export const useServerNotificationSetting = (serverId: string): ScopeNotificationSetting => {
    const context = useContext(NotificationSettingsContext);
    const state = context?.state ?? initialNotificationSettingsState;
    const setServer = context?.setServer;
    const resetServer = context?.resetServer;
    const choice = choiceOf(state, 'server', serverId);

    const set = useCallback(
        (request: NotificationSettingRequest) => (setServer ? setServer(serverId, request) : missingProvider()),
        [setServer, serverId],
    );
    const reset = useCallback(() => (resetServer ? resetServer(serverId) : missingProvider()), [resetServer, serverId]);

    return {
        ...choice,
        custom: isCustomChoice(choice),
        pending: !!context?.pending[scopeKey('server', serverId)],
        set,
        reset,
    };
};

/** The setting of a channel of `serverId`. Without a provider it reads as the default, and saving rejects. */
export const useChannelNotificationSetting = (channelId: string, serverId: string): ChannelNotificationSetting => {
    const context = useContext(NotificationSettingsContext);
    const state = context?.state ?? initialNotificationSettingsState;
    const setChannel = context?.setChannel;
    const resetChannel = context?.resetChannel;
    const choice = choiceOf(state, 'channel', channelId);
    const serverMuted = choiceOf(state, 'server', serverId).muted;

    const set = useCallback(
        (request: NotificationSettingRequest) => (setChannel ? setChannel(channelId, request) : missingProvider()),
        [setChannel, channelId],
    );
    const reset = useCallback(
        () => (resetChannel ? resetChannel(channelId) : missingProvider()),
        [resetChannel, channelId],
    );

    return {
        ...choice,
        custom: isCustomChoice(choice),
        pending: !!context?.pending[scopeKey('channel', channelId)],
        serverLevel: serverLevelOf(state, serverId),
        serverMuted,
        silenced: choice.muted || serverMuted,
        set,
        reset,
    };
};
