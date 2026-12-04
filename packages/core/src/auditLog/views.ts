import type { AuditLogEntry } from '@discordia/api';
import { AUDIT_LOG_TEXTS } from './texts';
import type { AuditEntryView, AuditPerson, AuditPhrasePart } from './types';

// The durations the mute dialog offers, with the label it shows. The entry uses the same label
// when the duration is one of them.
const MUTE_LABELS: ReadonlyMap<number, string> = new Map([
    [60, '60 segundos'],
    [5 * 60, '5 minutos'],
    [10 * 60, '10 minutos'],
    [60 * 60, '1 hora'],
    [24 * 60 * 60, '1 día'],
    [7 * 24 * 60 * 60, '1 semana'],
]);

const DAY = 24 * 60 * 60;
const HOUR = 60 * 60;

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

/** A mute's duration in words: the dialog's label if it is one of its, otherwise days, hours or minutes. */
export const formatMuteDuration = (seconds: number): string => {
    const label = MUTE_LABELS.get(seconds);
    if (label) return label;
    if (seconds % DAY === 0) return plural(seconds / DAY, 'día', 'días');
    if (seconds % HOUR === 0) return plural(seconds / HOUR, 'hora', 'horas');
    if (seconds % 60 === 0) return plural(seconds / 60, 'minuto', 'minutos');
    return plural(seconds, 'segundo', 'segundos');
};

// Always the date and the hour: an entry may be from another day. 24 hours on purpose, since the
// default of es-AR depends on the ICU version.
const formatDateTime = (iso: string): string => {
    const date = new Date(iso);
    const day = date.toLocaleDateString('es-AR', { day: '2-digit', month: '2-digit', year: 'numeric' });
    const time = date.toLocaleTimeString('es-AR', { hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
    return `${day} ${time}`;
};

const LOADING: AuditPerson = { status: 'loading' };

const person = (userId: string, people: ReadonlyMap<string, AuditPerson>): AuditPhrasePart => ({
    kind: 'person',
    userId,
    person: people.get(userId) ?? LOADING,
});

const detailOf = (entry: AuditLogEntry): string | null => {
    if (entry.action === 'ban') return entry.ban_reason;
    if (entry.action === 'mute' && entry.mute_duration_seconds !== null && entry.muted_until !== null) {
        return AUDIT_LOG_TEXTS.muteDetail(formatMuteDuration(entry.mute_duration_seconds), formatDateTime(entry.muted_until));
    }
    return null;
};

/**
 * The view of one entry. The phrase comes in parts, so each app draws the photo next to each name
 * without repeating the grammar. People are looked up in `people`; one not there yet is loading,
 * and nobody is ever shown by their id. A deleted role is only its name.
 */
export const toAuditEntryView = (entry: AuditLogEntry, people: ReadonlyMap<string, AuditPerson>): AuditEntryView => {
    const affected: AuditPhrasePart =
        entry.action === 'role_delete'
            ? { kind: 'role', name: entry.target_role_name ?? '' }
            : person(entry.target_user_id ?? '', people);
    return {
        id: entry.id,
        icon: entry.action,
        phrase: [
            person(entry.actor_id, people),
            { kind: 'text', text: AUDIT_LOG_TEXTS.phrases[entry.action].between },
            affected,
        ],
        detail: detailOf(entry),
        when: formatDateTime(entry.created_at),
    };
};
