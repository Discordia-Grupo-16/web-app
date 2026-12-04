import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import type { ReportGroups, ReportGroupView } from '@discordia/core';
import { ReportsPage } from './ReportsPage';

vi.mock('@discordia/core', async (importOriginal) => ({
    ...(await importOriginal<typeof import('@discordia/core')>()),
    useAuth: () => ({ user: { id: 'me', name: 'Yo', avatarUrl: null } }),
    usePublicProfiles: () =>
        new Map([
            ['marcos', { id: 'marcos', name: 'marcos', avatarUrl: null, bio: null }],
            ['juli', { id: 'juli', name: 'juli', avatarUrl: null, bio: null }],
            ['nico', { id: 'nico', name: 'nico_r', avatarUrl: null, bio: null }],
            ['gabo', { id: 'gabo', name: 'gabo', avatarUrl: null, bio: null }],
        ]),
    // Known names for the mentions; the real hook asks identity through a provider.
    useMentionNames: () => ({
        user: (id: string) => (id === '11111111-1111-4111-8111-111111111111' ? 'Ana' : undefined),
        role: (id: string) => (id === '33333333-3333-4333-8333-333333333333' ? 'Moderador' : undefined),
    }),
}));

const entry = (reportId: string, reporterId: string, reason: string) => ({
    reportId,
    reporterId,
    reason,
    createdAt: '2026-12-01T12:00:00Z',
});

const messageGroup: ReportGroupView = {
    key: 'message:m1',
    type: 'message',
    messageId: 'm1',
    channelId: 'c1',
    authorId: 'marcos',
    count: 3,
    lastReportedAt: '2026-12-01T12:00:00Z',
    versions: [
        { content: 'Ese libro es para idiotas, igual que los que lo leen.', attachments: [], editedAt: null, deletedAt: null, reports: [entry('r1', 'juli', 'Insulta a todos')] },
        { content: 'Ese libro es para idiotas.', attachments: [], editedAt: '2026-12-01T11:00:00Z', deletedAt: null, reports: [entry('r2', 'nico', 'Lo editó')] },
    ],
    notFound: [],
    uncaptured: [entry('r3', 'juli', 'Todavía sin copia')],
};

const userGroup: ReportGroupView = {
    key: 'user:gabo',
    type: 'user',
    userId: 'gabo',
    count: 1,
    lastReportedAt: '2026-12-01T10:00:00Z',
    reports: [entry('r4', 'juli', 'Pega links en todos los canales')],
};

const notFoundGroup: ReportGroupView = {
    key: 'message:m9',
    type: 'message',
    messageId: 'm9',
    channelId: 'gone',
    authorId: null,
    count: 1,
    lastReportedAt: '2026-12-01T09:00:00Z',
    versions: [],
    notFound: [entry('r5', 'juli', 'Armado a mano')],
    uncaptured: [],
};

const reports = (overrides: Partial<ReportGroups> = {}): ReportGroups => ({
    groups: [messageGroup, userGroup],
    loading: false,
    failure: null,
    hasMore: false,
    loadingMore: false,
    loadMore: vi.fn(),
    reload: vi.fn(),
    review: vi.fn(async () => undefined),
    reviewing: new Set(),
    reviewFailure: null,
    ...overrides,
});

const renderPage = (value: ReportGroups) =>
    render(<ReportsPage reports={value} channelNames={new Map([['c1', 'general']])} />);

describe('ReportsPage', () => {
    it('shows each group with its versions, its reasons and who reported', () => {
        renderPage(reports());

        const [message, member] = screen.getAllByRole('article');
        expect(within(message).getByText('marcos')).toBeInTheDocument();
        expect(within(message).getByText('en #general')).toBeInTheDocument();
        expect(within(message).getByText('Ese libro es para idiotas, igual que los que lo leen.')).toBeInTheDocument();
        expect(within(message).getByText('Ese libro es para idiotas.')).toBeInTheDocument();
        expect(within(message).getByText('El contenido no está disponible todavía')).toBeInTheDocument();
        expect(within(message).getByText('Insulta a todos')).toBeInTheDocument();
        expect(within(message).getByText('nico_r')).toBeInTheDocument();
        expect(within(member).getByText('gabo')).toBeInTheDocument();
        expect(within(member).getByText('Pega links en todos los canales')).toBeInTheDocument();
    });

    it('shows the mentions of the reported message by name, never as the raw mark', () => {
        const withMentions: ReportGroupView = {
            ...messageGroup,
            versions: [{ content: '<@11111111-1111-4111-8111-111111111111> holaaa <@&33333333-3333-4333-8333-333333333333>', attachments: [], editedAt: null, deletedAt: null, reports: [entry('r1', 'juli', 'Spam')] }],
            uncaptured: [],
        };
        renderPage(reports({ groups: [withMentions] }));

        expect(screen.getByText('@Ana holaaa @Moderador')).toBeInTheDocument();
        expect(screen.queryByText(/<@/)).not.toBeInTheDocument();
    });

    it('shows the attachments of a message that is only an attachment', () => {
        const pdf = { url: 'https://res.cloudinary.com/demo/raw/upload/reglas.pdf', filename: 'reglas.pdf', contentType: 'application/pdf' };
        const foto = { url: 'https://res.cloudinary.com/demo/image/upload/foto.png', filename: 'foto.png', contentType: 'image/png' };
        const onlyFiles: ReportGroupView = {
            ...messageGroup,
            versions: [{ content: '', attachments: [pdf, foto], editedAt: null, deletedAt: null, reports: [entry('r1', 'juli', 'Spam')] }],
            uncaptured: [],
        };
        renderPage(reports({ groups: [onlyFiles] }));

        expect(screen.getByRole('link', { name: /reglas\.pdf/ })).toHaveAttribute('href', pdf.url);
        expect(screen.getByRole('img', { name: 'foto.png' })).toHaveAttribute('src', foto.url);
    });

    it('an invalid copy reads "Mensaje no encontrado"', () => {
        renderPage(reports({ groups: [notFoundGroup] }));

        expect(screen.getAllByText('Mensaje no encontrado').length).toBeGreaterThan(0);
        expect(screen.getByText('Armado a mano')).toBeInTheDocument();
    });

    it('reviews a group without asking for confirmation', async () => {
        const value = reports();
        renderPage(value);

        const [message] = screen.getAllByRole('article');
        await userEvent.setup().click(within(message).getByRole('button', { name: 'Marcar como revisado' }));

        expect(value.review).toHaveBeenCalledWith(messageGroup);
    });

    it('shows the review failure on its card', () => {
        renderPage(reports({ reviewFailure: { key: 'user:gabo', failure: 'service' } }));

        const [, member] = screen.getAllByRole('article');
        expect(within(member).getByRole('alert')).toHaveTextContent('No se pudo marcar como revisado. Reintentá');
    });

    it('says when there is nothing pending', () => {
        renderPage(reports({ groups: [] }));

        expect(screen.getByText('No hay reportes pendientes')).toBeInTheDocument();
    });

    it('without the permission it shows nothing but why', () => {
        renderPage(reports({ failure: 'forbidden', groups: [] }));

        expect(screen.getByText('No tenés permiso para ver los reportes')).toBeInTheDocument();
        expect(screen.queryByRole('article')).not.toBeInTheDocument();
    });

    it('a failure of the list offers to retry', async () => {
        const value = reports({ failure: 'service', groups: [] });
        renderPage(value);

        await userEvent.setup().click(screen.getByRole('button', { name: 'Reintentar' }));

        expect(value.reload).toHaveBeenCalled();
    });

    it('loads more when asked', async () => {
        const value = reports({ hasMore: true });
        renderPage(value);

        await userEvent.setup().click(screen.getByRole('button', { name: 'Cargar más' }));

        expect(value.loadMore).toHaveBeenCalled();
    });
});
