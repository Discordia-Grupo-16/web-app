import type { AuditLogFailure } from './types';
import { AUDIT_LOG_TEXTS } from './texts';

/**
 * What a failed read of the audit log means. The gateway's errors bring no
 * code of their own, so a 403 is told apart by its detail: a suspended server
 * says so, and anything else is not being allowed to see it.
 */
export const classifyAuditLogError = (error: unknown): AuditLogFailure => {
    const axiosLike = error as
        | { isAxiosError?: boolean; response?: { status?: number; data?: { detail?: unknown } } }
        | null;
    if (!axiosLike?.isAxiosError) return 'service';
    const status = axiosLike.response?.status;
    // No response at all: the request never reached the gateway.
    if (status === undefined) return 'network';
    if (status === 403) {
        return axiosLike.response?.data?.detail === AUDIT_LOG_TEXTS.suspended ? 'suspended' : 'forbidden';
    }
    if (status === 404) return 'server-gone';
    return 'service';
};
