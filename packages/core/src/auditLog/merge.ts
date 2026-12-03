import type { AuditLogEntry } from '@discordia/api';

/** The entries loaded plus a newest page read again, newest first and without repeats. */
export const mergeAuditEntries = (_loaded: readonly AuditLogEntry[], _page: readonly AuditLogEntry[]): AuditLogEntry[] => [];
