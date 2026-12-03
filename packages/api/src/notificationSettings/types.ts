/**
 * Qué genera una notificación destacada en un canal (SCRUM-78). Con ningún nivel un mensaje deja de
 * contar como no leído: el nivel solo decide qué se destaca.
 */
export type NotificationLevel = 'all' | 'mentions' | 'none';

export type NotificationScope = 'server' | 'channel';

/**
 * Ajuste de notificación del usuario para un servidor o un canal (SCRUM-77 y SCRUM-78). El silencio
 * (`muted`) va aparte del nivel: silenciar no toca `level`, así reactivar devuelve el que se eligió.
 * El nivel que rige en cada canal lo resuelve `chat` y llega en `ChannelUnread.notificationLevel`.
 */
export interface NotificationSetting {
    scopeType: NotificationScope;
    /** El `serverId` o el `channelId`, según `scopeType`. */
    scopeId: string;
    /** El servidor del ajuste. Si `scopeType` es `server`, es igual a `scopeId`. */
    serverId: string;
    /** `null` hereda: el canal, del servidor; el servidor, el valor por defecto. */
    level: NotificationLevel | null;
    muted: boolean;
    /** Lo pone `chat` al guardar. Ordena los cambios que llegan por el frame. */
    updatedAt: string;
}

/** Body del `PUT` de un ajuste. Lleva los dos campos siempre: si falta uno, `chat` responde `400`. */
export interface NotificationSettingRequest {
    level: NotificationLevel | null;
    muted: boolean;
}
