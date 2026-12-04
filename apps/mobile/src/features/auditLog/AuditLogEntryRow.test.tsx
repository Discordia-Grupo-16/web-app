import { render, screen, within } from '@testing-library/react-native';
import type { AuditLogEntry } from '@discordia/api';
import { toAuditEntryView, type AuditPerson } from '@discordia/core';
import { AuditLogEntryRow } from './AuditLogEntryRow';

const ready = (name: string, avatarUrl: string | null = null): AuditPerson => ({ status: 'ready', name, avatarUrl });
const people = new Map<string, AuditPerson>([
  ['ana', ready('Ana', 'https://cdn/ana.png')],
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
  render(<AuditLogEntryRow entry={toAuditEntryView(entry(fields), who)} />);

// The words of the phrase, without the photos' initials.
const phraseWords = () =>
  within(screen.getByTestId('audit-phrase'))
    .getAllByText(/.+/)
    .map((node) => node.props.children)
    .filter((text) => typeof text === 'string' && text.length > 1)
    .join(' ');

describe('AuditLogEntryRow', () => {
  it.each([
    [{ action: 'kick' as const }, 'Ana expulsó a Lucía'],
    [{ action: 'ban' as const }, 'Ana baneó a Lucía'],
    [{ action: 'unban' as const }, 'Ana revocó el baneo de Lucía'],
    [{ action: 'mute' as const, mute_duration_seconds: 3600, muted_until: '2026-12-03T16:40:00Z' }, 'Ana silenció a Lucía'],
    [{ action: 'unmute' as const }, 'Ana le quitó el silencio a Lucía'],
  ])('%o reads as its phrase', async (fields, text) => {
    await renderEntry(fields);

    expect(phraseWords()).toBe(text);
  });

  it('the ban reason goes under the phrase', async () => {
    await renderEntry({ action: 'ban', ban_reason: 'spam en #general' });

    expect(screen.getByText('spam en #general')).toBeOnTheScreen();
  });

  it('the mute shows its duration and its end', async () => {
    await renderEntry({ action: 'mute', mute_duration_seconds: 3600, muted_until: '2026-12-03T16:40:00Z' });

    expect(screen.getByText(/^1 hora · hasta el \d{2}\/\d{2}\/2026 \d{2}:\d{2}$/)).toBeOnTheScreen();
  });

  it('a deleted role has only its name, no photo', async () => {
    await renderEntry({ action: 'role_delete', target_user_id: null, target_role_name: 'Moderadores' });

    expect(phraseWords()).toBe('Ana eliminó el rol Moderadores');
    expect(screen.getAllByTestId('audit-avatar', { includeHiddenElements: true })).toHaveLength(1);
  });

  it('someone not available shows the generic photo and never an id', async () => {
    await renderEntry({ action: 'kick' }, new Map<string, AuditPerson>([['ana', ready('Ana')], ['lucia', { status: 'unavailable' }]]));

    expect(screen.getByText('Usuario no disponible')).toBeOnTheScreen();
    expect(screen.queryByText('lucia')).toBeNull();
    expect(screen.getAllByTestId('audit-avatar', { includeHiddenElements: true })).toHaveLength(2);
  });

  it('shows when it happened', async () => {
    await renderEntry({ action: 'kick' });

    expect(screen.getByText(/^\d{2}\/\d{2}\/2026 \d{2}:\d{2}$/)).toBeOnTheScreen();
  });
});
