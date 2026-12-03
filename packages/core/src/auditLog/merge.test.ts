import type { AuditLogEntry } from '@discordia/api';
import { describe, expect, it } from 'vitest';
import { mergeAuditEntries } from './merge';

const at = (id: string, minute: number): AuditLogEntry => ({
    id,
    action: 'kick',
    actor_id: 'a',
    target_user_id: 'u',
    target_role_name: null,
    ban_reason: null,
    mute_duration_seconds: null,
    muted_until: null,
    created_at: `2026-12-03T15:${String(minute).padStart(2, '0')}:00.000000Z`,
});

const ids = (entries: AuditLogEntry[]) => entries.map(e => e.id);

describe('mergeAuditEntries', () => {
    it('new entries on top', () => {
        const loaded = [at('c', 30), at('b', 20), at('a', 10)];
        const page = [at('d', 40), at('c', 30), at('b', 20)];

        expect(ids(mergeAuditEntries(loaded, page))).toEqual(['d', 'c', 'b', 'a']);
    });

    it('no duplicates when new entries arrive between pages', () => {
        const loaded = [at('c', 30), at('b', 20), at('a', 10)];
        const page = [at('e', 50), at('d', 40), at('c', 30)];

        const merged = mergeAuditEntries(loaded, page);

        expect(ids(merged)).toEqual(['e', 'd', 'c', 'b', 'a']);
        expect(new Set(ids(merged)).size).toBe(merged.length);
    });

    it('ties on the date are ordered by id, newest id first', () => {
        const loaded = [at('a', 10)];
        const page = [at('b', 10), at('a', 10)];

        expect(ids(mergeAuditEntries(loaded, page))).toEqual(['b', 'a']);
    });

    it('replaces when the first page does not overlap', () => {
        const loaded = [at('b', 20), at('a', 10)];
        const page = [at('z', 59), at('y', 58)];

        expect(ids(mergeAuditEntries(loaded, page))).toEqual(['z', 'y']);
    });

    it('nothing loaded: the page as it came', () => {
        expect(ids(mergeAuditEntries([], [at('b', 20), at('a', 10)]))).toEqual(['b', 'a']);
    });
});
