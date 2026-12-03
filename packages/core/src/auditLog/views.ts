import type { AuditLogEntry } from '@discordia/api';
import type { AuditEntryView, AuditPerson } from './types';

/** The view of one entry: the phrase in parts, the detail under it and when. */
export const toAuditEntryView = (
    entry: AuditLogEntry,
    _people: ReadonlyMap<string, AuditPerson>,
): AuditEntryView => ({ id: entry.id, icon: entry.action, phrase: [], detail: null, when: '' });

/** A mute's duration in words: "1 hora", "3 días". */
export const formatMuteDuration = (_seconds: number): string => '';
