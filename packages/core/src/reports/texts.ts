import { REPORT_REASON_MAX } from './reason';
import type { ReportFailure, ReportListFailure } from './types';

const reports = (n: number) => (n === 1 ? '1 reporte' : `${n} reportes`);

// The same texts on web and mobile (Reportar mensaje o usuario).
export const REPORT_TEXTS = {
    action: 'Reportar',
    reportMessageLabel: 'Reportar mensaje',
    reportUserLabel: (name: string) => `Reportar a ${name}`,
    titleMessage: 'Reportar mensaje',
    titleUser: (name: string) => `Reportar a ${name}`,
    // It does not promise the reported one won't find out: if they are a moderator, they see it too.
    noticeMessage: (serverName: string) =>
        `Los moderadores de ${serverName} van a ver el mensaje, tu motivo y que lo reportaste vos.`,
    noticeUser: (serverName: string) => `Los moderadores de ${serverName} van a ver tu motivo y que lo reportaste vos.`,
    checking: 'Cargando...',
    reasonLabel: 'Motivo',
    reasonPlaceholder: 'Contales a los moderadores qué pasó',
    reasonCounter: (length: number) => `${length}/${REPORT_REASON_MAX}`,
    reasonTooLong: `El motivo no puede superar los ${REPORT_REASON_MAX} caracteres`,
    submit: 'Enviar reporte',
    sending: 'Enviando...',
    cancel: 'Cancelar',
    close: 'Cerrar',
    retry: 'Reintentar',
    sentTitle: 'Reporte enviado',
    sentBody: 'Los moderadores lo van a revisar.',
    done: 'Listo',
    alreadyTitle: 'Ya lo reportaste',
    alreadyMessage:
        'Ya tenés un reporte pendiente sobre este mensaje. Cuando un moderador lo revise, vas a poder reportarlo de nuevo.',
    alreadyUser:
        'Ya tenés un reporte pendiente sobre este usuario. Cuando un moderador lo revise, vas a poder reportarlo de nuevo.',
    understood: 'Entendido',
    channelGone: 'Ese mensaje ya no existe',
    userGone: 'Ese usuario ya no es miembro del servidor',
    noChannelAccess: 'No tenés acceso a ese canal',
    noServerAccess: 'Ya no podés reportar en este servidor',
    invalid: `Revisá el motivo: tiene que tener entre 1 y ${REPORT_REASON_MAX} caracteres`,
    network: 'No hay conexión. Reintentá',
    service: 'No se pudo enviar el reporte. Reintentá',

    sectionTitle: 'Moderación',
    pendingItem: 'Reportes',
    pageTitle: 'Reportes pendientes',
    pendingBadge: (n: number) => `${reports(n)} pendientes`,
    empty: 'No hay reportes pendientes',
    typeMessage: 'Mensaje',
    typeUser: 'Usuario',
    count: reports,
    inChannel: (channelName: string) => `en #${channelName}`,
    originalVersion: 'Como estaba al reportarlo',
    editedVersion: 'Editado después',
    deletedVersion: 'Ya estaba borrado al reportarlo',
    reasons: 'Motivos',
    notFound: 'Mensaje no encontrado',
    uncaptured: 'El contenido no está disponible todavía',
    review: 'Marcar como revisado',
    reviewing: 'Marcando...',
    loadMore: 'Cargar más',
    loading: 'Cargando...',
    forbidden: 'No tenés permiso para ver los reportes',
    listNetwork: 'No hay conexión. Reintentá',
    listService: 'No se pudieron cargar los reportes. Reintentá',
    reviewService: 'No se pudo marcar como revisado. Reintentá',
} as const;

/** What the reporter reads after a failed send. */
export const reportFailureText = (failure: ReportFailure, targetType: 'message' | 'user'): string => {
    switch (failure) {
        case 'channel-gone':
            return REPORT_TEXTS.channelGone;
        case 'user-gone':
            return REPORT_TEXTS.userGone;
        case 'no-access':
            return targetType === 'message' ? REPORT_TEXTS.noChannelAccess : REPORT_TEXTS.noServerAccess;
        case 'invalid':
            return REPORT_TEXTS.invalid;
        case 'network':
            return REPORT_TEXTS.network;
        case 'service':
            return REPORT_TEXTS.service;
    }
};

/** What a moderator reads when the list or a review fails. */
export const reportListFailureText = (failure: ReportListFailure): string => {
    switch (failure) {
        case 'forbidden':
            return REPORT_TEXTS.forbidden;
        case 'network':
            return REPORT_TEXTS.listNetwork;
        case 'service':
            return REPORT_TEXTS.listService;
    }
};
