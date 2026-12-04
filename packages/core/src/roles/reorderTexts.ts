import { ROLE_DELETION_TEXTS } from './texts';
import type { RoleReorderError } from './types';

// The same texts on web and mobile (SCRUM-65, Reordenar jerarquía de roles). Only the subtitle
// changes, because it names the gesture of each platform.
export const ROLE_REORDER_TEXTS = {
    action: 'Reordenar',
    title: 'Reordenar roles',
    subtitleWeb: 'Arrastrá los roles. El de más arriba manda sobre los de abajo. No cambia los permisos de nadie.',
    subtitleMobile:
        'Mantené apretado ≡ y arrastrá. El de más arriba manda sobre los de abajo. No cambia los permisos de nadie.',
    dropRejected: 'No podés subir un rol hasta tu altura o por encima',
    loading: 'Cargando...',
    locked: 'Está a tu altura o por encima: no lo podés mover',
    save: 'Guardar',
    saving: 'Guardando...',
    cancel: 'Cancelar',
    close: 'Cerrar',
    retry: 'Reintentar',
    moveUp: 'Subir',
    moveDown: 'Bajar',
    rejectedFallback: 'No tenés permiso para reordenar roles',
    conflict: 'La lista de roles cambió mientras la ordenabas. Revisá el orden actual y volvé a intentar',
    serverGone: 'El servidor ya no existe',
    network: ROLE_DELETION_TEXTS.network,
    service: ROLE_DELETION_TEXTS.service,
} as const;

export const roleReorderErrorText = (error: RoleReorderError): string => {
    switch (error.kind) {
        case 'rejected':
        case 'conflict':
            return error.message;
        case 'server-gone':
            return ROLE_REORDER_TEXTS.serverGone;
        case 'network':
            return ROLE_REORDER_TEXTS.network;
        case 'service':
            return ROLE_REORDER_TEXTS.service;
    }
};
