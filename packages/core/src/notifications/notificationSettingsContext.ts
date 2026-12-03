import { createContext } from 'react';
import type { NotificationSettingRequest } from '@discordia/api';
import type { NotificationSettingsState } from './settingsStore';

export interface NotificationSettingsContextValue {
    state: NotificationSettingsState;
    /** The scopes (`scopeKey`) with a request on its way, so the selector can wait for it. */
    pending: Record<string, true>;
    /**
     * Saves the setting of a server or a channel. There is no optimistic update: the state changes
     * with the answer, and rejects with the HTTP error (`notificationSettingErrorText`). A second call
     * for the same scope while one is in flight gets that same promise and sends nothing.
     */
    setServer: (serverId: string, request: NotificationSettingRequest) => Promise<void>;
    setChannel: (channelId: string, request: NotificationSettingRequest) => Promise<void>;
    /** Back to the default (a server) or to inheriting (a channel). Same rules as `setServer`. */
    resetServer: (serverId: string) => Promise<void>;
    resetChannel: (channelId: string) => Promise<void>;
}

export const NotificationSettingsContext = createContext<NotificationSettingsContextValue | null>(null);
