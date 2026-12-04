import type { AxiosInstance } from 'axios';
import { describe, expect, it, vi } from 'vitest';
import { createReportsService } from './service';
import type { Report, ReportGroupPage, ReportSnapshot } from './types';

const report: Report = {
    id: 'r1',
    serverId: 'srv',
    targetType: 'user',
    targetId: 'u1',
    channelId: null,
    reason: 'Spam',
    status: 'pending',
    createdAt: '2026-12-01T12:00:00.000000Z',
};

const page: ReportGroupPage = { data: [], meta: { nextCursor: 'next' } };

const snapshot: ReportSnapshot = {
    reportId: 'r1',
    messageId: 'm1',
    channelId: 'c1',
    status: 'invalid',
    authorId: null,
    content: null,
    attachments: [],
    createdAt: null,
    editedAt: null,
    deletedAt: null,
};

const setup = () => {
    const apiClient = {
        get: vi.fn(async (url: string) => {
            if (url.endsWith('/reports/mine')) return { data: { data: { pending: true } } };
            if (url.endsWith('/report-groups')) return { data: page };
            if (url.endsWith('/report-summary')) return { data: { data: { pendingGroups: 3 } } };
            return { data: { data: [snapshot] } };
        }),
        post: vi.fn(async () => ({ data: { data: report } })),
    };
    return { apiClient, service: createReportsService(apiClient as unknown as AxiosInstance) };
};

describe('createReportsService', () => {
    it('asks for an own pending report with the target in the query', async () => {
        const { apiClient, service } = setup();

        await expect(service.hasPendingReport('srv', 'message', 'm1')).resolves.toBe(true);

        expect(apiClient.get).toHaveBeenCalledWith('/api/v1/servers/srv/reports/mine', {
            params: { targetType: 'message', targetId: 'm1' },
        });
    });

    it('creates a report with the body as the contract names it', async () => {
        const { apiClient, service } = setup();
        const request = { targetType: 'user' as const, targetId: 'u1', reason: 'Spam', clientReportId: 'c-1' };

        await expect(service.createReport('srv', request)).resolves.toEqual(report);

        expect(apiClient.post).toHaveBeenCalledWith('/api/v1/servers/srv/reports', request);
    });

    it('lists the first page without a cursor and the next one with it', async () => {
        const { apiClient, service } = setup();

        await expect(service.listReportGroups('srv')).resolves.toEqual(page);
        await service.listReportGroups('srv', 'next');

        expect(apiClient.get).toHaveBeenNthCalledWith(1, '/api/v1/servers/srv/report-groups', { params: undefined });
        expect(apiClient.get).toHaveBeenNthCalledWith(2, '/api/v1/servers/srv/report-groups', {
            params: { before: 'next' },
        });
    });

    it('reads the pending group count out of the envelope', async () => {
        const { apiClient, service } = setup();

        await expect(service.getPendingGroupCount('srv')).resolves.toBe(3);

        expect(apiClient.get).toHaveBeenCalledWith('/api/v1/servers/srv/report-summary');
    });

    it('reviews a group up to the newest report of the card', async () => {
        const { apiClient, service } = setup();

        await expect(service.reviewReportGroup('srv', 'user', 'u1', '2026-12-01T12:00:00Z')).resolves.toBeUndefined();

        expect(apiClient.post).toHaveBeenCalledWith('/api/v1/servers/srv/report-reviews', {
            targetType: 'user',
            targetId: 'u1',
            upTo: '2026-12-01T12:00:00Z',
        });
    });

    it('asks chat for the snapshots with the message ids separated by commas', async () => {
        const { apiClient, service } = setup();

        await expect(service.getReportSnapshots('srv', ['m1', 'm2'])).resolves.toEqual([snapshot]);

        expect(apiClient.get).toHaveBeenCalledWith('/api/v1/servers/srv/report-snapshots', {
            params: { messageIds: 'm1,m2' },
        });
    });
});
