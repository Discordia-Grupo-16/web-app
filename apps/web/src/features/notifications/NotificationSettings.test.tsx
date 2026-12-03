import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { NotificationSetting } from '@discordia/api';
import { NotificationSettingsContext, type NotificationSettingsContextValue } from '@discordia/core';
import { ChannelNotificationButton, ServerNotificationButton } from './NotificationSettingsButton';

const setting = (overrides: Partial<NotificationSetting>): NotificationSetting => ({
    scopeType: 'server',
    scopeId: 's1',
    serverId: 's1',
    level: null,
    muted: false,
    updatedAt: '2026-11-29T12:00:00Z',
    ...overrides,
});

const contextOf = (settings: NotificationSetting[] = [], pending: Record<string, true> = {}): NotificationSettingsContextValue => ({
    state: { byScope: Object.fromEntries(settings.map(s => [`${s.scopeType}:${s.scopeId}`, s])), sinceLoad: {} },
    pending,
    setServer: vi.fn(async () => {}),
    setChannel: vi.fn(async () => {}),
    resetServer: vi.fn(async () => {}),
    resetChannel: vi.fn(async () => {}),
});

const renderChannel = (context: NotificationSettingsContextValue) =>
    render(
        <NotificationSettingsContext.Provider value={context}>
            <ChannelNotificationButton channelId="c1" serverId="s1" channelName="general" />
        </NotificationSettingsContext.Provider>,
    );

const renderServer = (context: NotificationSettingsContextValue) =>
    render(
        <NotificationSettingsContext.Provider value={context}>
            <ServerNotificationButton serverId="s1" serverName="Alfa" />
        </NotificationSettingsContext.Provider>,
    );

const openChannel = () => userEvent.click(screen.getByRole('button', { name: 'Notificaciones del canal' }));
const openServer = () => userEvent.click(screen.getByRole('button', { name: 'Notificaciones del servidor' }));

afterEach(() => {
    vi.restoreAllMocks();
});

describe('the channel selector', () => {
    it('choosing "Nada" sends the PUT of the channel with the level and the current silence', async () => {
        const context = contextOf();
        renderChannel(context);
        await openChannel();

        expect(screen.getByRole('dialog', { name: 'Notificaciones de #general' })).toBeInTheDocument();
        await userEvent.click(screen.getByRole('radio', { name: 'Nada' }));

        expect(context.setChannel).toHaveBeenCalledWith('c1', { level: 'none', muted: false });
    });

    it('with nothing chosen it inherits, and says what the server has', async () => {
        renderChannel(contextOf([setting({ level: 'all' })]));
        await openChannel();

        expect(screen.getByRole('radio', { name: 'Igual que el servidor (Todos los mensajes)' })).toBeChecked();
        expect(screen.getByRole('button', { name: 'Restablecer' })).toBeDisabled();
    });

    it('going back to "Igual que el servidor" sends level null', async () => {
        const context = contextOf([setting({ scopeType: 'channel', scopeId: 'c1', level: 'all' })]);
        renderChannel(context);
        await openChannel();

        expect(screen.getByRole('radio', { name: 'Todos los mensajes' })).toBeChecked();
        await userEvent.click(screen.getByRole('radio', { name: 'Igual que el servidor (Solo menciones)' }));

        expect(context.setChannel).toHaveBeenCalledWith('c1', { level: null, muted: false });
    });

    // CA3 of SCRUM-77: unmuting brings back the level that was chosen, because muting does not touch it.
    it('the switch mutes and unmutes without changing the level', async () => {
        const context = contextOf([setting({ scopeType: 'channel', scopeId: 'c1', level: 'all', muted: true })]);
        renderChannel(context);
        await openChannel();

        const toggle = screen.getByRole('switch', { name: 'Silenciar' });
        expect(toggle).toBeChecked();
        await userEvent.click(toggle);

        expect(context.setChannel).toHaveBeenCalledWith('c1', { level: 'all', muted: false });
    });

    it('choosing a level on a muted channel keeps it muted', async () => {
        const context = contextOf([setting({ scopeType: 'channel', scopeId: 'c1', level: 'all', muted: true })]);
        renderChannel(context);
        await openChannel();

        await userEvent.click(screen.getByRole('radio', { name: 'Nada' }));

        expect(context.setChannel).toHaveBeenCalledWith('c1', { level: 'none', muted: true });
    });

    it('"Restablecer" calls the DELETE of the channel', async () => {
        const context = contextOf([setting({ scopeType: 'channel', scopeId: 'c1', level: 'none' })]);
        renderChannel(context);
        await openChannel();

        await userEvent.click(screen.getByRole('button', { name: 'Restablecer' }));

        expect(context.resetChannel).toHaveBeenCalledWith('c1');
    });

    it('a muted server says so, and the bell of the channel is crossed', async () => {
        const { container } = renderChannel(contextOf([setting({ muted: true })]));

        expect(container.querySelector('.lucide-bell-off')).not.toBeNull();
        await openChannel();
        expect(screen.getByText(/El servidor está silenciado/)).toBeInTheDocument();
    });

    it('waits while a request for the channel is on its way', async () => {
        renderChannel(contextOf([], { 'channel:c1': true }));
        await openChannel();

        expect(screen.getByRole('radio', { name: 'Nada' })).toBeDisabled();
        expect(screen.getByRole('switch', { name: 'Silenciar' })).toBeDisabled();
        expect(screen.getByRole('button', { name: 'Restablecer' })).toBeDisabled();
    });

    it.each([
        [403, 'Ya no tenés acceso a este canal o servidor.'],
        [404, 'Este canal ya no existe.'],
    ])('a %i says why and closes: the channel is gone from the user', async (status, text) => {
        const alert = vi.spyOn(window, 'alert').mockImplementation(() => {});
        const context = contextOf();
        vi.mocked(context.setChannel).mockRejectedValueOnce({ response: { status } });
        renderChannel(context);
        await openChannel();

        await userEvent.click(screen.getByRole('radio', { name: 'Nada' }));

        await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
        expect(alert).toHaveBeenCalledWith(text);
    });

    it('any other error stays in the dialog, so the user can try again', async () => {
        const alert = vi.spyOn(window, 'alert').mockImplementation(() => {});
        const context = contextOf();
        vi.mocked(context.setChannel).mockRejectedValueOnce({ response: { status: 500 } });
        renderChannel(context);
        await openChannel();

        await userEvent.click(screen.getByRole('radio', { name: 'Nada' }));

        expect(await screen.findByRole('alert')).toHaveTextContent('No se pudo guardar la preferencia. Probá de nuevo.');
        expect(screen.getByRole('dialog')).toBeInTheDocument();
        expect(alert).not.toHaveBeenCalled();
    });

    it('closes with the button and by clicking outside', async () => {
        renderChannel(contextOf());
        await openChannel();
        await userEvent.click(screen.getByRole('button', { name: 'Cerrar' }));
        expect(screen.queryByRole('dialog')).not.toBeInTheDocument();

        await openChannel();
        await userEvent.click(screen.getByRole('dialog').parentElement!);
        expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    });
});

describe('the server selector', () => {
    it('has no inheriting option: with nothing chosen it shows the default', async () => {
        renderServer(contextOf());
        await openServer();

        expect(screen.getByRole('dialog', { name: 'Notificaciones de Alfa' })).toBeInTheDocument();
        expect(screen.getByRole('radio', { name: 'Solo menciones' })).toBeChecked();
        expect(screen.queryByRole('radio', { name: /Igual que el servidor/ })).not.toBeInTheDocument();
    });

    it('muting the server sends its PUT, keeping the level', async () => {
        const context = contextOf([setting({ level: 'all' })]);
        renderServer(context);
        await openServer();

        await userEvent.click(screen.getByRole('switch', { name: 'Silenciar' }));
        await userEvent.click(screen.getByRole('radio', { name: 'Nada' }));

        expect(context.setServer).toHaveBeenNthCalledWith(1, 's1', { level: 'all', muted: true });
        expect(context.setServer).toHaveBeenNthCalledWith(2, 's1', { level: 'none', muted: false });
    });

    it('"Restablecer" calls the DELETE of the server, and the bell is crossed while it is muted', async () => {
        const context = contextOf([setting({ muted: true })]);
        const { container } = renderServer(context);
        expect(container.querySelector('.lucide-bell-off')).not.toBeNull();
        await openServer();

        await userEvent.click(screen.getByRole('button', { name: 'Restablecer' }));

        expect(context.resetServer).toHaveBeenCalledWith('s1');
    });
});
