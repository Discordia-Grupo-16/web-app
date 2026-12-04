import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import type { ReportSource, ReportTarget } from '@discordia/core';
import { ReportDialog } from './ReportDialog';

vi.mock('@discordia/core', async (importOriginal) => ({
    ...(await importOriginal<typeof import('@discordia/core')>()),
    // Known names for the mentions; the real hook asks identity through a provider.
    useMentionNames: () => ({
        user: (id: string) => (id === '11111111-1111-4111-8111-111111111111' ? 'Ana' : undefined),
        role: (id: string) => (id === '33333333-3333-4333-8333-333333333333' ? 'Moderador' : undefined),
    }),
}));

const message: ReportTarget = {
    type: 'message',
    serverId: 'srv',
    channelId: 'c1',
    messageId: 'm1',
    authorId: 'author',
    content: 'Ese libro es para idiotas',
    createdAt: '2026-12-01T18:05:00Z',
    editedAt: null,
};
const member: ReportTarget = { type: 'user', serverId: 'srv', userId: 'u1' };

const fakeSource = (overrides: Partial<ReportSource> = {}): ReportSource => ({
    hasPendingReport: vi.fn(async () => false),
    createReport: vi.fn(async () => undefined),
    listReportGroups: vi.fn(),
    getPendingGroupCount: vi.fn(),
    reviewReportGroup: vi.fn(),
    getReportSnapshots: vi.fn(),
    ...overrides,
});

const renderDialog = (source: ReportSource, target: ReportTarget = message) => {
    const onClose = vi.fn();
    const onAccessLost = vi.fn();
    render(
        <ReportDialog
            source={source}
            target={target}
            targetName="marcos"
            serverName="Club de lectura"
            newClientReportId={() => 'client-1'}
            onClose={onClose}
            onAccessLost={onAccessLost}
        />,
    );
    return { onClose, onAccessLost, user: userEvent.setup() };
};

describe('ReportDialog', () => {
    it('shows the message, who will see it and the counter, and sends the report', async () => {
        const source = fakeSource();
        const { user, onClose } = renderDialog(source);

        expect(await screen.findByRole('heading', { name: 'Reportar mensaje' })).toBeInTheDocument();
        expect(screen.getByText('Ese libro es para idiotas')).toBeInTheDocument();
        expect(
            screen.getByText(
                'Los moderadores de Club de lectura van a ver el mensaje, tu motivo y que lo reportaste vos.',
            ),
        ).toBeInTheDocument();
        expect(screen.getByText('0/500')).toBeInTheDocument();
        expect(screen.getByRole('button', { name: 'Enviar reporte' })).toBeDisabled();

        await user.type(screen.getByLabelText('Motivo'), 'Insulta');
        expect(screen.getByText('7/500')).toBeInTheDocument();
        await user.click(screen.getByRole('button', { name: 'Enviar reporte' }));

        expect(await screen.findByRole('heading', { name: 'Reporte enviado' })).toBeInTheDocument();
        expect(screen.getByText('Los moderadores lo van a revisar.')).toBeInTheDocument();
        await user.click(screen.getByRole('button', { name: 'Listo' }));
        expect(onClose).toHaveBeenCalled();
    });

    it('shows the mentions of the message by name, never as the raw mark', async () => {
        renderDialog(fakeSource(), { ...message, content: '<@11111111-1111-4111-8111-111111111111> holaaa <@&33333333-3333-4333-8333-333333333333>' });

        expect(await screen.findByText('@Ana holaaa @Moderador')).toBeInTheDocument();
        expect(screen.queryByText(/<@/)).not.toBeInTheDocument();
    });

    it('shows the attachments of a message that is only an attachment', async () => {
        const pdf = { url: 'https://res.cloudinary.com/demo/raw/upload/reglas.pdf', filename: 'reglas.pdf', contentType: 'application/pdf' };
        renderDialog(fakeSource(), { ...message, content: '', attachments: [pdf] });

        expect(await screen.findByRole('link', { name: /reglas\.pdf/ })).toHaveAttribute('href', pdf.url);
    });

    it('a member report names the member', async () => {
        renderDialog(fakeSource(), member);

        expect(await screen.findByRole('heading', { name: 'Reportar a marcos' })).toBeInTheDocument();
    });

    it('a pending report does not open the form', async () => {
        renderDialog(fakeSource({ hasPendingReport: vi.fn(async () => true) }));

        expect(await screen.findByRole('heading', { name: 'Ya lo reportaste' })).toBeInTheDocument();
        expect(screen.getByText(/Ya tenés un reporte pendiente sobre este mensaje/)).toBeInTheDocument();
        expect(screen.queryByLabelText('Motivo')).not.toBeInTheDocument();
    });

    it('a failure keeps the reason and offers to retry', async () => {
        const createReport = vi
            .fn()
            .mockRejectedValueOnce({ isAxiosError: true, response: { status: 503 } })
            .mockResolvedValueOnce(undefined);
        const { user } = renderDialog(fakeSource({ createReport }));
        await user.type(await screen.findByLabelText('Motivo'), 'Spam');
        await user.click(screen.getByRole('button', { name: 'Enviar reporte' }));

        expect(await screen.findByRole('alert')).toHaveTextContent('No se pudo enviar el reporte. Reintentá');
        expect(screen.getByLabelText('Motivo')).toHaveValue('Spam');
        await user.click(screen.getByRole('button', { name: 'Reintentar' }));

        expect(await screen.findByRole('heading', { name: 'Reporte enviado' })).toBeInTheDocument();
    });

    it('a reason over 500 cannot be sent', async () => {
        const { user } = renderDialog(fakeSource());
        const reason = await screen.findByLabelText('Motivo');

        await user.click(reason);
        await user.paste('a'.repeat(501));

        expect(screen.getByText('501/500')).toBeInTheDocument();
        expect(screen.getByRole('button', { name: 'Enviar reporte' })).toBeDisabled();
    });

    it('a lost channel says so and lets the app read the server again', async () => {
        const { user, onAccessLost } = renderDialog(
            fakeSource({ createReport: vi.fn(async () => Promise.reject({ isAxiosError: true, response: { status: 403 } })) }),
        );
        await user.type(await screen.findByLabelText('Motivo'), 'Spam');
        await user.click(screen.getByRole('button', { name: 'Enviar reporte' }));

        await waitFor(() => expect(screen.getByRole('alert')).toHaveTextContent('No tenés acceso a ese canal'));
        expect(onAccessLost).toHaveBeenCalled();
    });
});
