import type { AxiosInstance } from 'axios';
import type { AuditLogPage } from './types';

/**
 * The moderation audit log of a server. community decides who may read it
 * (VIEW_AUDIT_LOG) and answers newest first.
 */
export const createAuditLogService = (apiClient: AxiosInstance) => ({
    /** A page of entries. `before` undefined: the newest page; otherwise the id of the last entry loaded. */
    getAuditLog: (serverId: string, before?: string): Promise<AuditLogPage> =>
        apiClient
            .get<AuditLogPage>(`/api/v1/servers/${serverId}/audit-log`, {
                params: before ? { before } : undefined,
            })
            .then(r => r.data),
});

export type AuditLogService = ReturnType<typeof createAuditLogService>;
