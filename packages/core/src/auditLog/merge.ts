import type { AuditLogEntry } from '@discordia/api';

// Newest first, and the id breaks ties, the same order community answers in. The dates come from
// community with the same number of digits, so comparing the strings compares the instants.
const newestFirst = (a: AuditLogEntry, b: AuditLogEntry) => {
    if (a.created_at !== b.created_at) return a.created_at < b.created_at ? 1 : -1;
    return a.id < b.id ? 1 : a.id > b.id ? -1 : 0;
};

/** `entries` without repeated ids, newest first. */
export const uniqueNewestFirst = (entries: readonly AuditLogEntry[]): AuditLogEntry[] => {
    const byId = new Map<string, AuditLogEntry>();
    for (const entry of entries) if (!byId.has(entry.id)) byId.set(entry.id, entry);
    return [...byId.values()].sort(newestFirst);
};

/**
 * The entries loaded plus the newest page read again, newest first and without repeats. If the
 * page shares no entry with what was loaded, more entries came in than fit in a page: there would
 * be a hole between them, so the page replaces what was loaded.
 */
export const mergeAuditEntries = (loaded: readonly AuditLogEntry[], page: readonly AuditLogEntry[]): AuditLogEntry[] => {
    const loadedIds = new Set(loaded.map(entry => entry.id));
    const overlaps = page.some(entry => loadedIds.has(entry.id));
    if (loaded.length > 0 && page.length > 0 && !overlaps) return uniqueNewestFirst(page);
    return uniqueNewestFirst([...page, ...loaded]);
};
