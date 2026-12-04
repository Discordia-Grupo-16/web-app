import { render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { MODERATE_MEMBERS, VIEW_CHANNEL } from '@discordia/core';
import type { Server } from '@discordia/api';
import { useCurrentServer } from '@/features/servers';
import { reportSource } from '@/shared/api';
import { ReportsRoute } from './ReportsRoute';

vi.mock('@/shared/api', () => ({
    reportSource: {
        hasPendingReport: vi.fn(),
        createReport: vi.fn(),
        listReportGroups: vi.fn(async () => ({ data: [], meta: { nextCursor: null } })),
        getPendingGroupCount: vi.fn(),
        reviewReportGroup: vi.fn(),
        getReportSnapshots: vi.fn(async () => []),
    },
    // The roles name the role mentions of the reported messages.
    rolesService: { listRoles: vi.fn(async () => []) },
}));
vi.mock('@/features/servers', () => ({ useCurrentServer: vi.fn() }));
vi.mock('@discordia/core', async (importOriginal) => ({
    ...(await importOriginal<typeof import('@discordia/core')>()),
    useAuth: () => ({ user: { id: 'me', name: 'Yo', avatarUrl: null } }),
    usePublicProfiles: () => new Map(),
    // Known names for the mentions; the real hook asks identity through a provider.
    useMentionNames: () => ({
        user: (id: string) => (id === '11111111-1111-4111-8111-111111111111' ? 'Ana' : undefined),
        role: (id: string) => (id === '33333333-3333-4333-8333-333333333333' ? 'Moderador' : undefined),
    }),
}));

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

const renderAt = (myPermissions: number) => {
    vi.mocked(useCurrentServer).mockReturnValue({ server: server(myPermissions) } as ReturnType<typeof useCurrentServer>);
    render(
        <MemoryRouter initialEntries={['/servers/srv/reports']}>
            <Routes>
                <Route path="/servers/:serverId/reports" element={<ReportsRoute />} />
            </Routes>
        </MemoryRouter>,
    );
};

describe('ReportsRoute', () => {
    beforeEach(() => {
        vi.clearAllMocks();
    });

    it('a moderator sees the pending reports of the server', async () => {
        renderAt(VIEW_CHANNEL | MODERATE_MEMBERS);

        expect(await screen.findByText('No hay reportes pendientes')).toBeInTheDocument();
        expect(reportSource.listReportGroups).toHaveBeenCalledWith('srv');
    });

    it('without MODERATE_MEMBERS it says so and asks for nothing', () => {
        renderAt(VIEW_CHANNEL);

        expect(screen.getByText('No tenés permiso para ver los reportes')).toBeInTheDocument();
        expect(reportSource.listReportGroups).not.toHaveBeenCalled();
    });
});
