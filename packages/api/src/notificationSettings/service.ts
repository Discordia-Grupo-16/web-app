import type { AxiosInstance } from 'axios';
import type { NotificationSetting, NotificationSettingRequest } from './types';

const BASE = '/api/v1/users/me/notification-settings';

export const createNotificationSettingsService = (apiClient: AxiosInstance) => ({
    /** Los ajustes guardados, solo de servidores donde el usuario sigue siendo miembro activo. */
    listNotificationSettings: (): Promise<NotificationSetting[]> =>
        apiClient.get<{ data: NotificationSetting[] }>(BASE).then(r => r.data.data),

    /** Reemplaza el ajuste del servidor. Responde el guardado, también si no cambió nada. */
    putServerNotificationSetting: (
        serverId: string,
        request: NotificationSettingRequest,
    ): Promise<NotificationSetting> =>
        apiClient
            .put<{ data: NotificationSetting }>(`${BASE}/servers/${serverId}`, request)
            .then(r => r.data.data),

    /** Vuelve al valor por defecto. No toca los ajustes de los canales del servidor. */
    deleteServerNotificationSetting: (serverId: string): Promise<void> =>
        apiClient.delete(`${BASE}/servers/${serverId}`).then(() => undefined),

    /** Reemplaza el ajuste del canal. Un canal que no es de texto responde `400`. */
    putChannelNotificationSetting: (
        channelId: string,
        request: NotificationSettingRequest,
    ): Promise<NotificationSetting> =>
        apiClient
            .put<{ data: NotificationSetting }>(`${BASE}/channels/${channelId}`, request)
            .then(r => r.data.data),

    /** Vuelve a heredar del servidor. No pide `VIEW_CHANNEL`: quien perdió el acceso puede limpiar. */
    deleteChannelNotificationSetting: (channelId: string): Promise<void> =>
        apiClient.delete(`${BASE}/channels/${channelId}`).then(() => undefined),
});

export type NotificationSettingsService = ReturnType<typeof createNotificationSettingsService>;
