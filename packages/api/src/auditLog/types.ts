/** A moderation action of the audit log. */
export type AuditAction = 'kick' | 'ban' | 'unban' | 'mute' | 'unmute' | 'role_delete';

/** One entry as community returns it. Names and photos come from identity. */
export interface AuditLogEntry {
    id: string;
    action: AuditAction;
    actor_id: string;
    /** null only for role_delete. */
    target_user_id: string | null;
    /** Only for role_delete: the name the role had when it was deleted. */
    target_role_name: string | null;
    /** Only for ban; null when no reason was given. */
    ban_reason: string | null;
    /** Only for mute. */
    mute_duration_seconds: number | null;
    /** Only for mute. ISO-8601 in UTC. */
    muted_until: string | null;
    /** ISO-8601 in UTC. */
    created_at: string;
}

export interface AuditLogPage {
    data: AuditLogEntry[];
    meta: { has_more: boolean };
}
