import type { AxiosInstance } from 'axios';
import { describe, expect, it, vi } from 'vitest';
import { createAuditLogService } from './service';
import type { AuditLogPage } from './types';

const page: AuditLogPage = {
    data: [
        {
            id: 'e1',
            action: 'ban',
            actor_id: 'u1',
            target_user_id: 'u2',
            target_role_name: null,
            ban_reason: 'spam',
            mute_duration_seconds: null,
            muted_until: null,
            created_at: '2026-12-03T12:00:00.000000Z',
        },
    ],
    meta: { has_more: true },
};

const setup = () => {
    const apiClient = { get: vi.fn(async () => ({ data: page })) };
    return { apiClient, service: createAuditLogService(apiClient as unknown as AxiosInstance) };
};

describe('createAuditLogService', () => {
    it('asks for the newest page without a cursor', async () => {
        const { apiClient, service } = setup();

        await expect(service.getAuditLog('srv')).resolves.toEqual(page);

        expect(apiClient.get).toHaveBeenCalledWith('/api/v1/servers/srv/audit-log', { params: undefined });
    });

    it('sends before only when it comes', async () => {
        const { apiClient, service } = setup();

        await service.getAuditLog('srv', 'e1');

        expect(apiClient.get).toHaveBeenCalledWith('/api/v1/servers/srv/audit-log', { params: { before: 'e1' } });
    });
});
