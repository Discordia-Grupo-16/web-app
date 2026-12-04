import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import type { AuditLogEntry } from '@discordia/api';
import { toAuditEntryView, type AuditPerson } from '@discordia/core';
import { AuditLogEntryRow } from './AuditLogEntryRow';

const ready = (name: string, avatarUrl: string | null = null): AuditPerson => ({ status: 'ready', name, avatarUrl });
const people = new Map<string, AuditPerson>([
    ['ana', ready('Ana', 'ana.png')],
    ['lucia', ready('Lucía')],
]);

const entry = (fields: Partial<AuditLogEntry>): AuditLogEntry => ({
    id: 'e1',
    action: 'kick',
    actor_id: 'ana',
    target_user_id: 'lucia',
    target_role_name: null,
    ban_reason: null,
    mute_duration_seconds: null,
    muted_until: null,
    created_at: '2026-12-03T15:40:00.000000Z',
    ...fields,
});

const renderEntry = (fields: Partial<AuditLogEntry>, who = people) =>
    render(
        <ul>
            <AuditLogEntryRow entry={toAuditEntryView(entry(fields), who)} />
        </ul>,
    );

const phrase = () => screen.getByRole('listitem').querySelector('p')?.textContent;

describe('AuditLogEntryRow', () => {
    it.each([
        // Ana has a photo (an image, no text); Lucía has none, so her initial "L" goes before her name.
        [{ action: 'kick' as const }, 'Ana expulsó a LLucía'],
        [{ action: 'ban' as const }, 'Ana baneó a LLucía'],
        [{ action: 'unban' as const }, 'Ana revocó el baneo de LLucía'],
        [{ action: 'mute' as const, mute_duration_seconds: 3600, muted_until: '2026-12-03T16:40:00Z' }, 'Ana silenció a LLucía'],
        [{ action: 'unmute' as const }, 'Ana le quitó el silencio a LLucía'],
    ])('%o reads as its phrase', (fields, text) => {
        renderEntry(fields);

        expect(phrase()).toBe(text);
    });

    it('the ban reason goes under the phrase', () => {
        renderEntry({ action: 'ban', ban_reason: 'spam en #general' });

        expect(screen.getByText('spam en #general')).toBeInTheDocument();
    });

    it('the mute shows its duration and its end', () => {
        renderEntry({ action: 'mute', mute_duration_seconds: 3600, muted_until: '2026-12-03T16:40:00Z' });

        expect(screen.getByText(/^1 hora · hasta el \d{2}\/\d{2}\/2026 \d{2}:\d{2}$/)).toBeInTheDocument();
    });

    it('a deleted role has only its name, no photo', () => {
        renderEntry({ action: 'role_delete', target_user_id: null, target_role_name: 'Moderadores' });

        expect(phrase()).toBe('Ana eliminó el rol Moderadores');
        expect(screen.getAllByTestId('audit-avatar')).toHaveLength(1);
    });

    it('someone not available shows the generic photo and never an id', () => {
        renderEntry({ action: 'kick' }, new Map<string, AuditPerson>([['ana', ready('Ana')], ['lucia', { status: 'unavailable' }]]));

        expect(phrase()).toContain('Usuario no disponible');
        expect(phrase()).not.toContain('lucia');
        expect(screen.getAllByTestId('audit-avatar')).toHaveLength(2);
    });

    it('shows when it happened', () => {
        renderEntry({ action: 'kick' });

        expect(screen.getByRole('listitem').querySelector('time')?.textContent).toMatch(/^\d{2}\/\d{2}\/2026 \d{2}:\d{2}$/);
    });
});
