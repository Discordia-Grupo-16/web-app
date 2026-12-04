import type { AuditAction, AuditLogEntry } from '@discordia/api';
import { describe, expect, it } from 'vitest';
import type { AuditPerson } from './types';
import { formatMuteDuration, toAuditEntryView } from './views';

const ANA = 'ana-id';
const LUCIA = 'lucia-id';

const entry = (action: AuditAction, fields: Partial<AuditLogEntry> = {}): AuditLogEntry => ({
    id: `e-${action}`,
    action,
    actor_id: ANA,
    target_user_id: action === 'role_delete' ? null : LUCIA,
    target_role_name: null,
    ban_reason: null,
    mute_duration_seconds: null,
    muted_until: null,
    created_at: '2026-12-03T15:40:00.000000Z',
    ...fields,
});

const ready = (name: string): AuditPerson => ({ status: 'ready', name, avatarUrl: null });

const people = new Map<string, AuditPerson>([
    [ANA, ready('Ana')],
    [LUCIA, ready('Lucía')],
]);

const pad = (n: number) => String(n).padStart(2, '0');
// The expected date written by hand from the local clock, not with the formatter under test.
const local = (iso: string) => {
    const d = new Date(iso);
    return `${pad(d.getDate())}/${pad(d.getMonth() + 1)}/${d.getFullYear()} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
};

const phraseText = (action: AuditAction, fields?: Partial<AuditLogEntry>) =>
    toAuditEntryView(entry(action, fields), people)
        .phrase.map(part => (part.kind === 'person' ? (part.person.status === 'ready' ? part.person.name : '?') : part.kind === 'role' ? part.name : part.text))
        .join(' ');

describe('toAuditEntryView', () => {
    it('six phrases', () => {
        expect([
            phraseText('kick'),
            phraseText('ban'),
            phraseText('unban'),
            phraseText('mute', { mute_duration_seconds: 3600, muted_until: '2026-12-03T16:40:00Z' }),
            phraseText('unmute'),
            phraseText('role_delete', { target_role_name: 'Moderadores' }),
        ]).toEqual([
            'Ana expulsó a Lucía',
            'Ana baneó a Lucía',
            'Ana revocó el baneo de Lucía',
            'Ana silenció a Lucía',
            'Ana le quitó el silencio a Lucía',
            'Ana eliminó el rol Moderadores',
        ]);
    });

    it('deleted role has only its name', () => {
        const view = toAuditEntryView(entry('role_delete', { target_role_name: 'Moderadores' }), people);

        expect(view.phrase).toEqual([
            { kind: 'person', userId: ANA, person: ready('Ana') },
            { kind: 'text', text: 'eliminó el rol' },
            { kind: 'role', name: 'Moderadores' },
        ]);
    });

    it('ban reason as detail', () => {
        expect(toAuditEntryView(entry('ban', { ban_reason: 'spam en #general' }), people).detail).toBe(
            'spam en #general',
        );
    });

    it('ban without reason has no detail', () => {
        const view = toAuditEntryView(entry('ban'), people);

        expect(view.phrase).toHaveLength(3);
        expect(view.detail).toBeNull();
    });

    it('mute shows duration and until', () => {
        const until = '2026-12-02T22:30:00Z';
        const view = toAuditEntryView(entry('mute', { mute_duration_seconds: 3600, muted_until: until }), people);

        expect(view.detail).toBe(`1 hora · hasta el ${local(until)}`);
    });

    it('when is the date and time on the local clock', () => {
        const view = toAuditEntryView(entry('kick'), people);

        expect(view.when).toBe(local('2026-12-03T15:40:00.000000Z'));
        expect(view.icon).toBe('kick');
        expect(view.id).toBe('e-kick');
    });

    it('person unavailable is never an id', () => {
        const view = toAuditEntryView(entry('kick'), new Map([[ANA, { status: 'unavailable' } as AuditPerson]]));

        expect(view.phrase).toEqual([
            { kind: 'person', userId: ANA, person: { status: 'unavailable' } },
            { kind: 'text', text: 'expulsó a' },
            { kind: 'person', userId: LUCIA, person: { status: 'loading' } },
        ]);
    });

    it('uses the current name', () => {
        const renamed = new Map(people).set(LUCIA, ready('Lu'));

        expect(toAuditEntryView(entry('kick'), renamed).phrase[2]).toEqual({
            kind: 'person',
            userId: LUCIA,
            person: ready('Lu'),
        });
    });
});

describe('formatMuteDuration', () => {
    it('uses the label the dialog offers', () => {
        expect([60, 300, 600, 3600, 86400, 604800].map(formatMuteDuration)).toEqual([
            '60 segundos',
            '5 minutos',
            '10 minutos',
            '1 hora',
            '1 día',
            '1 semana',
        ]);
    });

    it('writes any other duration in days, hours or minutes', () => {
        expect([3 * 86400, 2 * 3600, 90 * 60, 45].map(formatMuteDuration)).toEqual([
            '3 días',
            '2 horas',
            '90 minutos',
            '45 segundos',
        ]);
    });
});
