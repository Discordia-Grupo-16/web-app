import { render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
    BAN_MEMBERS,
    KICK_MEMBERS,
    MODERATE_MEMBERS,
    VIEW_AUDIT_LOG,
    VIEW_CHANNEL,
    useAuditLog,
    type AuditLog,
    type UseAuditLogOptions,
} from '@discordia/core';
import type { Server } from '@discordia/api';
import { useCurrentServer } from '@/features/servers';
import { AuditLogRoute } from './AuditLogRoute';

vi.mock('@/shared/api', () => ({ auditLogSource: { getAuditLog: vi.fn() } }));
vi.mock('@/shared/hooks/useLiveRefresh', () => ({ useLiveRefresh: vi.fn() }));
vi.mock('@/features/servers', () => ({ useCurrentServer: vi.fn() }));
vi.mock('@discordia/core', async (importOriginal) => ({
    ...(await importOriginal<typeof import('@discordia/core')>()),
    useAuditLog: vi.fn(),
}));

const emptyLog: AuditLog = {
    entries: [],
    loading: false,
    failure: null,
    hasMore: false,
    loadingMore: false,
    loadMoreFailure: null,
    loadMore: vi.fn(),
    refresh: vi.fn(),
    retry: vi.fn(),
};

const server = (myPermissions: number): Server => ({
    id: 'srv',
    name: 'Club de lectura',
    description: null,
    owner_id: 'owner',
    avatar_url: null,
    banner_url: null,
    created_at: '2026-10-01T00:00:00Z',
    my_permissions: myPermissions,
    my_permission_names: [],
    my_muted_until: null,
    channels: [],
    categories: [],
});

const reload = vi.fn();

const renderAt = (myPermissions: number) => {
    vi.mocked(useCurrentServer).mockReturnValue({ server: server(myPermissions), reload } as unknown as ReturnType<
        typeof useCurrentServer
    >);
    return render(
        <MemoryRouter initialEntries={['/servers/srv/audit-log']}>
            <Routes>
                <Route path="/servers/:serverId/audit-log" element={<AuditLogRoute />} />
                <Route path="/" element={<p>Inicio</p>} />
            </Routes>
        </MemoryRouter>,
    );
};

const lastOptions = (): UseAuditLogOptions => vi.mocked(useAuditLog).mock.calls.at(-1)![0];

describe('AuditLogRoute', () => {
    beforeEach(() => {
        vi.clearAllMocks();
        vi.mocked(useAuditLog).mockReturnValue(emptyLog);
    });

    it('whoever has VIEW_AUDIT_LOG sees the log of the server', () => {
        renderAt(VIEW_CHANNEL | VIEW_AUDIT_LOG);

        expect(screen.getByRole('heading', { name: 'Registro de auditoría' })).toBeInTheDocument();
        expect(lastOptions()).toMatchObject({ serverId: 'srv', enabled: true });
    });

    it('without the bit it says so and asks for nothing, even with the other moderation bits', () => {
        renderAt(VIEW_CHANNEL | MODERATE_MEMBERS | KICK_MEMBERS | BAN_MEMBERS);

        expect(screen.getByText('No tenés permiso para ver el registro de auditoría')).toBeInTheDocument();
        expect(lastOptions().enabled).toBe(false);
    });

    it('losing the bit with the page open replaces it with that text', () => {
        const view = renderAt(VIEW_CHANNEL | VIEW_AUDIT_LOG);
        vi.mocked(useCurrentServer).mockReturnValue({ server: server(VIEW_CHANNEL), reload } as unknown as ReturnType<
            typeof useCurrentServer
        >);

        view.rerender(
            <MemoryRouter initialEntries={['/servers/srv/audit-log']}>
                <Routes>
                    <Route path="/servers/:serverId/audit-log" element={<AuditLogRoute />} />
                </Routes>
            </MemoryRouter>,
        );

        expect(screen.getByText('No tenés permiso para ver el registro de auditoría')).toBeInTheDocument();
        expect(lastOptions().enabled).toBe(false);
    });

    it('a 403 reloads the server', () => {
        renderAt(VIEW_CHANNEL | VIEW_AUDIT_LOG);

        lastOptions().onAccessLost?.();

        expect(reload).toHaveBeenCalled();
    });

    it('a server that is gone goes home', async () => {
        renderAt(VIEW_CHANNEL | VIEW_AUDIT_LOG);

        lastOptions().onServerGone?.();

        expect(await screen.findByText('Inicio')).toBeInTheDocument();
    });
});
