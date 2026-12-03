import type { NotificationLevel } from '@discordia/api';

/** The names of the levels, the same in web and mobile. */
export const NOTIFICATION_LEVEL_LABELS: Record<NotificationLevel, string> = {
    all: 'Todos los mensajes',
    mentions: 'Solo menciones',
    none: 'Nada',
};

/** The channel option that sends `level: null`. */
export const INHERIT_LEVEL_LABEL = 'Igual que el servidor';

/**
 * Why a setting was not saved, from the HTTP status of the `PUT` or the `DELETE`. A `403` or a `404`
 * means the channel or the server is gone from the user's reach, so the selector closes after it.
 */
export const notificationSettingErrorText = (error: unknown): string => {
    const status = (error as { response?: { status?: number } } | null)?.response?.status;
    switch (status) {
        case 400:
            return 'Este canal no tiene notificaciones.';
        case 403:
            return 'Ya no tenés acceso a este canal o servidor.';
        case 404:
            return 'Este canal ya no existe.';
        default:
            return 'No se pudo guardar la preferencia. Probá de nuevo.';
    }
};
