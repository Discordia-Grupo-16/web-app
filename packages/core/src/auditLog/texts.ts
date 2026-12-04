import type { AuditAction } from '@discordia/api';
import type { AuditLogFailure } from './types';

/**
 * How each action reads, split around the people: "<actor> expulsó a <target>".
 * `between` goes between whoever acted and whoever was affected; for a deleted
 * role, between whoever acted and the role's name.
 */
const PHRASES: Record<AuditAction, { between: string }> = {
    kick: { between: 'expulsó a' },
    ban: { between: 'baneó a' },
    unban: { between: 'revocó el baneo de' },
    mute: { between: 'silenció a' },
    unmute: { between: 'le quitó el silencio a' },
    role_delete: { between: 'eliminó el rol' },
};

// The same texts on web and mobile (Ver registro de auditoría de moderación).
export const AUDIT_LOG_TEXTS = {
    title: 'Registro de auditoría',
    navItem: 'Registro de auditoría',
    phrases: PHRASES,
    empty: 'Todavía no hay acciones de moderación registradas',
    loading: 'Cargando...',
    loadingMore: 'Cargando más...',
    retry: 'Reintentar',
    muteDetail: (duration: string, until: string) => `${duration} · hasta el ${until}`,
    forbidden: 'No tenés permiso para ver el registro de auditoría',
    suspended: 'El servidor está suspendido',
    serverGone: 'El servidor ya no existe',
    network: 'No hay conexión. Reintentá',
    service: 'No se pudo cargar el registro. Reintentá',
} as const;

/** The message of a failure, the same in both apps. */
export const auditLogFailureText = (failure: AuditLogFailure): string => {
    switch (failure) {
        case 'forbidden':
            return AUDIT_LOG_TEXTS.forbidden;
        case 'suspended':
            return AUDIT_LOG_TEXTS.suspended;
        case 'server-gone':
            return AUDIT_LOG_TEXTS.serverGone;
        case 'network':
            return AUDIT_LOG_TEXTS.network;
        case 'service':
            return AUDIT_LOG_TEXTS.service;
    }
};
