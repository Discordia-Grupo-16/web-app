import type { AxiosInstance } from 'axios';
import { describe, expect, it, vi } from 'vitest';
import { createNotificationSettingsService } from './service';
import type { NotificationSetting } from './types';

const serverSetting: NotificationSetting = {
    scopeType: 'server',
    scopeId: 's1',
    serverId: 's1',
    level: 'all',
    muted: false,
    updatedAt: '2026-11-29T12:00:00.000Z',
};

const channelSetting: NotificationSetting = {
    scopeType: 'channel',
    scopeId: 'c1',
    serverId: 's1',
    level: null,
    muted: true,
    updatedAt: '2026-11-29T12:01:00.000Z',
};

const setup = () => {
    const apiClient = {
        get: vi.fn(async () => ({ data: { data: [serverSetting, channelSetting] } })),
        put: vi.fn(async (_url: string, _body?: unknown) => ({ data: { data: serverSetting } })),
        delete: vi.fn(async (_url: string) => ({ data: undefined })),
    };
    return {
        apiClient,
        service: createNotificationSettingsService(apiClient as unknown as AxiosInstance),
    };
};

describe('createNotificationSettingsService', () => {
    it('listNotificationSettings asks for the saved settings and unwraps data', async () => {
        const { apiClient, service } = setup();

        const result = await service.listNotificationSettings();

        expect(apiClient.get).toHaveBeenCalledWith('/api/v1/users/me/notification-settings');
        expect(result).toEqual([serverSetting, channelSetting]);
    });

    it('putServerNotificationSetting puts both fields to the server path and returns the saved setting', async () => {
        const { apiClient, service } = setup();

        const result = await service.putServerNotificationSetting('s1', { level: 'all', muted: false });

        expect(apiClient.put).toHaveBeenCalledWith('/api/v1/users/me/notification-settings/servers/s1', {
            level: 'all',
            muted: false,
        });
        expect(result).toEqual(serverSetting);
    });

    it('putChannelNotificationSetting sends level null as is: null inherits, it is not a missing field', async () => {
        const { apiClient, service } = setup();
        apiClient.put.mockResolvedValueOnce({ data: { data: channelSetting } });

        const result = await service.putChannelNotificationSetting('c1', { level: null, muted: true });

        expect(apiClient.put).toHaveBeenCalledWith('/api/v1/users/me/notification-settings/channels/c1', {
            level: null,
            muted: true,
        });
        expect(result).toEqual(channelSetting);
    });

    it('deleteServerNotificationSetting deletes the server path and resolves with nothing', async () => {
        const { apiClient, service } = setup();

        await expect(service.deleteServerNotificationSetting('s1')).resolves.toBeUndefined();

        expect(apiClient.delete).toHaveBeenCalledWith('/api/v1/users/me/notification-settings/servers/s1');
    });

    it('deleteChannelNotificationSetting deletes the channel path and resolves with nothing', async () => {
        const { apiClient, service } = setup();

        await expect(service.deleteChannelNotificationSetting('c1')).resolves.toBeUndefined();

        expect(apiClient.delete).toHaveBeenCalledWith('/api/v1/users/me/notification-settings/channels/c1');
    });

    it('lets an HTTP error through, so the caller can tell a 403 from a 404', async () => {
        const { apiClient, service } = setup();
        const forbidden = Object.assign(new Error('Forbidden'), { response: { status: 403 } });
        apiClient.put.mockRejectedValueOnce(forbidden);

        await expect(service.putChannelNotificationSetting('c1', { level: 'none', muted: false })).rejects.toBe(
            forbidden,
        );
    });
});
