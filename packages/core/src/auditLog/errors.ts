import type { AuditLogFailure } from './types';

/** What a failed read of the audit log means. */
export const classifyAuditLogError = (_error: unknown): AuditLogFailure => 'service';
