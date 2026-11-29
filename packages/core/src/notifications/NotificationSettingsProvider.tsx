import type { ReactNode } from 'react';
import { useAuth } from '../session/AuthProvider';
import type { Logger } from '../chat/useRealtimeController';
import { NotificationSettingsContext } from './notificationSettingsContext';
import {
    useNotificationSettingsController,
    type NotificationSettingsClient,
} from './useNotificationSettingsController';

interface NotificationSettingsProviderProps {
    service: NotificationSettingsClient;
    /** Error reporter. Pass `console` from the platform provider. */
    logger: Logger;
    children: ReactNode;
}

/**
 * Goes inside the realtime provider and inside `UnreadProvider`: it listens to the frames of the
 * settings, and asks for the unread state again after the user saves one.
 */
export const NotificationSettingsProvider = ({ service, logger, children }: NotificationSettingsProviderProps) => {
    const { user } = useAuth();
    const value = useNotificationSettingsController({ service, userId: user?.id ?? null, logger });
    return <NotificationSettingsContext.Provider value={value}>{children}</NotificationSettingsContext.Provider>;
};
