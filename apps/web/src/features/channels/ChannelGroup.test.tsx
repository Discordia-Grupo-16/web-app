import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { describe, expect, it, vi } from 'vitest';
import type { Channel } from '@discordia/api';
import type { NotificationSetting } from '@discordia/api';
import {
    NotificationSettingsContext,
    UnreadContext,
    type ChannelUnreadEntry,
    type NotificationSettingsContextValue,
    type UnreadState,
} from '@discordia/core';
import { ChannelGroup } from './ChannelGroup';

const channel = (id: string, name: string): Channel => ({
    id,
    server_id: 'srv',
    name,
    type: 'text',
    topic: null,
    category_id: null,
    position: 0,
    created_at: '2026-10-01T00:00:00Z',
});

const entry = (overrides: Partial<ChannelUnreadEntry> = {}): ChannelUnreadEntry => ({
    serverId: 'srv',
    lastMessageId: 'm2',
    lastMessageAt: '2026-11-02T12:02:00Z',
    lastReadMessageId: null,
    lastReadAt: null,
    unread: false,
    mentionCount: 0,
    notificationLevel: 'mentions',
    ...overrides,
});

const setting = (overrides: Partial<NotificationSetting>): NotificationSetting => ({
    scopeType: 'server',
    scopeId: 'srv',
    serverId: 'srv',
    level: null,
    muted: false,
    updatedAt: '2026-11-29T12:00:00Z',
    ...overrides,
});

const settingsOf = (...settings: NotificationSetting[]): NotificationSettingsContextValue => ({
    state: { byScope: Object.fromEntries(settings.map(s => [`${s.scopeType}:${s.scopeId}`, s])), sinceLoad: {} },
    pending: {},
    setServer: vi.fn(),
    setChannel: vi.fn(),
    resetServer: vi.fn(),
    resetChannel: vi.fn(),
});

const groupOf = (channels: Channel[]) => (
    <MemoryRouter>
        <ChannelGroup
            label="Canales de texto"
            channels={channels}
            serverId="srv"
            canManage={false}
            onAdd={vi.fn()}
            onDelete={vi.fn()}
            onEdit={vi.fn()}
        />
    </MemoryRouter>
);

const withProviders = (
    state: UnreadState,
    settings: NotificationSettingsContextValue,
    channels = [channel('c1', 'general'), channel('c2', 'random')],
) => (
    <UnreadContext.Provider value={{ state, setActiveChannel: vi.fn(), markAllRead: vi.fn() }}>
        <NotificationSettingsContext.Provider value={settings}>{groupOf(channels)}</NotificationSettingsContext.Provider>
    </UnreadContext.Provider>
);

const renderGroup = (state?: UnreadState) => {
    const group = groupOf([channel('c1', 'general'), channel('c2', 'random')]);
    return render(
        state ? (
            <UnreadContext.Provider value={{ state, setActiveChannel: vi.fn(), markAllRead: vi.fn() }}>
                {group}
            </UnreadContext.Provider>
        ) : (
            group
        ),
    );
};

describe('ChannelGroup unread marks', () => {
    it('shows a dot and bold only on the channel with news', () => {
        renderGroup({ byChannel: { c1: entry({ unread: true }), c2: entry({ unread: false }) } });

        expect(screen.getByText('general')).toHaveAttribute('data-unread', 'true');
        expect(screen.getByText('general')).toHaveClass('font-semibold');
        expect(screen.getByRole('img', { name: 'Mensajes sin leer en el canal general' })).toBeInTheDocument();
        expect(screen.getByText('random')).not.toHaveAttribute('data-unread');
        expect(screen.queryByRole('img', { name: /random/ })).not.toBeInTheDocument();
    });

    it('a mention stands out from plain activity: it shows its count instead of the dot', () => {
        renderGroup({ byChannel: { c1: entry({ unread: true, mentionCount: 2 }) } });

        expect(screen.getByRole('img', { name: '2 menciones sin leer en el canal general' })).toHaveTextContent('2');
        expect(screen.queryByRole('img', { name: 'Mensajes sin leer en el canal general' })).not.toBeInTheDocument();
    });

    it('says "mención" in the singular for one', () => {
        renderGroup({ byChannel: { c1: entry({ unread: true, mentionCount: 1 }) } });

        expect(screen.getByRole('img', { name: '1 mención sin leer en el canal general' })).toBeInTheDocument();
    });

    it('shows nothing without the unread provider', () => {
        renderGroup();

        expect(screen.getByText('general')).toBeInTheDocument();
        expect(screen.queryByRole('img')).not.toBeInTheDocument();
    });
});

describe('ChannelGroup notification levels (SCRUM-77 and SCRUM-78)', () => {
    it('with the level all, a channel with news and no mentions gets the red dot', () => {
        render(withProviders({ byChannel: { c1: entry({ unread: true, notificationLevel: 'all' }) } }, settingsOf()));

        expect(screen.getByRole('img', { name: 'Mensajes nuevos en el canal general' })).toBeInTheDocument();
        expect(screen.queryByRole('img', { name: 'Mensajes sin leer en el canal general' })).not.toBeInTheDocument();
    });

    it('a muted channel is dimmed with the crossed bell, and the other is not', () => {
        render(withProviders({ byChannel: {} }, settingsOf(setting({ scopeType: 'channel', scopeId: 'c1' , muted: true }))));

        expect(screen.getByText('general')).toHaveAttribute('data-silenced', 'true');
        expect(screen.getByRole('img', { name: 'El canal general está silenciado' })).toBeInTheDocument();
        expect(screen.getByText('random')).not.toHaveAttribute('data-silenced');
    });

    // chat resolves every channel of a muted server to none, which is what the answer of /unread says.
    it('muting the server dims all its channels and takes away the red pills, but leaves the dot; unmuting brings them back', () => {
        const mentioned = (notificationLevel: 'none' | 'mentions') => ({
            byChannel: {
                c1: entry({ unread: true, mentionCount: 2, notificationLevel }),
                c2: entry({ unread: true, mentionCount: 1, notificationLevel }),
            },
        });
        const { rerender } = render(withProviders(mentioned('none'), settingsOf(setting({ muted: true }))));

        for (const name of ['general', 'random']) {
            expect(screen.getByText(name)).toHaveAttribute('data-silenced', 'true');
            expect(screen.getByText(name)).toHaveAttribute('data-unread', 'true');
            expect(screen.getByText(name)).not.toHaveClass('font-semibold');
            expect(screen.getByRole('img', { name: `Mensajes sin leer en el canal ${name}` })).toBeInTheDocument();
        }
        expect(screen.queryByRole('img', { name: /menci/ })).not.toBeInTheDocument();

        rerender(withProviders(mentioned('mentions'), settingsOf(setting({ muted: false }))));

        expect(screen.getByText('general')).not.toHaveAttribute('data-silenced');
        expect(screen.getByRole('img', { name: '2 menciones sin leer en el canal general' })).toBeInTheDocument();
        expect(screen.getByRole('img', { name: '1 mención sin leer en el canal random' })).toBeInTheDocument();
    });

    it('a voice channel of a muted server is not dimmed: it has no messages to notify', () => {
        const voice = { ...channel('v1', 'charla'), type: 'voice' as const };
        render(withProviders({ byChannel: {} }, settingsOf(setting({ muted: true })), [voice]));

        expect(screen.getByText('charla')).not.toHaveAttribute('data-silenced');
        expect(screen.queryByRole('img', { name: /silenciado/ })).not.toBeInTheDocument();
    });
});
