import type { AuditAction, AuditLogPage } from '@discordia/api';

/** The endpoint the hook uses. Each app binds it in `shared/api`, like `reportSource`. */
export interface AuditLogSource {
    /** before undefined: the newest page. */
    getAuditLog: (serverId: string, before?: string) => Promise<AuditLogPage>;
}

export type AuditPerson =
    | { status: 'loading' }
    | { status: 'ready'; name: string; avatarUrl: string | null }
    /** identity failed, or the account does not come back (suspended or nonexistent). */
    | { status: 'unavailable' };

export type AuditPhrasePart =
    | { kind: 'person'; userId: string; person: AuditPerson }
    | { kind: 'text'; text: string }
    /** A deleted role: only its name, no photo, no color. */
    | { kind: 'role'; name: string };

export interface AuditEntryView {
    id: string;
    icon: AuditAction;
    phrase: AuditPhrasePart[];
    /** The ban reason, or the mute's duration and end. null: nothing under the phrase. */
    detail: string | null;
    /** Date and time in the device's time zone. */
    when: string;
}

export type AuditLogFailure = 'forbidden' | 'suspended' | 'server-gone' | 'network' | 'service';

export interface UseAuditLogOptions {
    source: AuditLogSource;
    /** undefined outside a server. */
    serverId: string | undefined;
    /** VIEW_AUDIT_LOG in `my_permissions`. false: the hook asks for nothing. */
    enabled: boolean;
    /** Optional. A 403: the caller re-reads the server. */
    onAccessLost?: () => void;
    /** Optional. A 404: the caller goes home. */
    onServerGone?: () => void;
}

export interface AuditLog {
    entries: AuditEntryView[];
    /** The first page is loading. */
    loading: boolean;
    /** The first page failed. null when it loaded. What was loaded before stays in `entries`. */
    failure: AuditLogFailure | null;
    hasMore: boolean;
    loadingMore: boolean;
    /** The last loadMore failed. null otherwise. */
    loadMoreFailure: AuditLogFailure | null;
    loadMore: () => void;
    /** Re-reads the newest page, merges it on top and asks again for the profiles that failed. */
    refresh: () => void;
    /** Retries what failed: the first page, or the next one. */
    retry: () => void;
}
