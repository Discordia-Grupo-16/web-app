import type { NotificationLevel } from '../notificationSettings/types';

/** Hasta qué mensaje leyó el usuario un canal. Es lo que devuelven los PUT y lo que trae el frame. */
export interface ReadState {
    channelId: string;
    serverId: string;
    lastReadMessageId: string;
    /** `createdAt` del mensaje leído, no la hora en que se marcó. */
    lastReadAt: string;
}

/** Un canal visible con mensajes, tal como lo devuelve `GET /users/me/unread`. */
export interface ChannelUnread {
    channelId: string;
    serverId: string;
    lastMessageId: string;
    lastMessageAt: string;
    lastReadMessageId: string | null;
    lastReadAt: string | null;
    unread: boolean;
    /**
     * Mensajes sin leer que mencionan al usuario, directo, por un rol suyo o con `@everyone`
     * (SCRUM-47). Cuenta desde lo leído y desde que entró al servidor, con tope 100. Un canal
     * silenciado sigue trayendo el número real: silenciar no marca nada como leído (SCRUM-77).
     */
    mentionCount: number;
    /**
     * El nivel que rige en el canal, ya resuelto por `chat` entre el canal, el servidor y el
     * silencio (SCRUM-78): un servidor o un canal silenciado da `none`. Sin ajustes, `mentions`.
     * Qué se destaca lo decide el cliente con este nivel.
     */
    notificationLevel: NotificationLevel;
}
