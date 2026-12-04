import type { AxiosInstance } from 'axios';
import { describe, expect, it, vi } from 'vitest';
import { createRolesService } from './service';
import type { Role } from './types';

const role: Role = {
    id: 'role-1',
    server_id: 'srv',
    name: 'Moderador',
    is_default: false,
    permissions: 3,
    permission_names: ['VIEW_CHANNEL', 'SEND_MESSAGES'],
    position: 1,
    created_at: '2026-10-01T00:00:00Z',
};

const setup = () => {
    const apiClient = {
        get: vi.fn(async () => ({ data: { data: [role] } })),
        post: vi.fn(async () => ({ data: { data: role } })),
        patch: vi.fn(async () => ({ data: { data: role } })),
        put: vi.fn(async () => ({ data: undefined })),
        delete: vi.fn(async () => ({ data: undefined })),
    };
    return { apiClient, service: createRolesService(apiClient as unknown as AxiosInstance) };
};

describe('updateRolePermissions', () => {
    it('sends the permissions by name and as JSON', () => {
        // The endpoint expects JSON, not a form like the rest of the service.
        const { apiClient, service } = setup();

        service.updateRolePermissions('srv', 'role-1', ['VIEW_CHANNEL', 'SEND_MESSAGES']);

        expect(apiClient.patch).toHaveBeenCalledWith('/api/v1/servers/srv/roles/role-1', {
            permissions: ['VIEW_CHANNEL', 'SEND_MESSAGES'],
        });
    });

    it('returns the updated role', async () => {
        const { service } = setup();

        const updated = await service.updateRolePermissions('srv', 'role-1', ['VIEW_CHANNEL']);

        expect(updated).toEqual(role);
    });

    it('allows leaving a role with no permission at all', async () => {
        const { apiClient, service } = setup();

        await service.updateRolePermissions('srv', 'role-1', []);

        expect(apiClient.patch).toHaveBeenCalledWith('/api/v1/servers/srv/roles/role-1', {
            permissions: [],
        });
    });
});

describe('assignRole and removeRole', () => {
    it('gives the role to the member', async () => {
        const { apiClient, service } = setup();

        await service.assignRole('srv', 'role-1', 'user-1');

        expect(apiClient.put).toHaveBeenCalledWith(
            '/api/v1/servers/srv/roles/role-1/members/user-1',
        );
    });

    it('takes the role away from the member', async () => {
        const { apiClient, service } = setup();

        await service.removeRole('srv', 'role-1', 'user-1');

        expect(apiClient.delete).toHaveBeenCalledWith(
            '/api/v1/servers/srv/roles/role-1/members/user-1',
        );
    });

    it('neither returns a body', async () => {
        const { service } = setup();

        await expect(service.assignRole('srv', 'r', 'u')).resolves.toBeUndefined();
        await expect(service.removeRole('srv', 'r', 'u')).resolves.toBeUndefined();
    });
});

describe('what was already there', () => {
    it('still lists the roles of the server', async () => {
        const { apiClient, service } = setup();

        const roles = await service.listRoles('srv');

        expect(apiClient.get).toHaveBeenCalledWith('/api/v1/servers/srv/roles/');
        expect(roles).toEqual([role]);
    });
});

describe('setDefaultRole', () => {
    it('marks the role as the default of the server', async () => {
        const { apiClient, service } = setup();

        await service.setDefaultRole('srv', 'role-1');

        expect(apiClient.put).toHaveBeenCalledWith(
            '/api/v1/servers/srv/roles/role-1/default',
        );
    });

    it('returns no body: the backend unmarks the previous one on its own', async () => {
        const { service } = setup();

        await expect(service.setDefaultRole('srv', 'role-1')).resolves.toBeUndefined();
    });
});

describe('deleteRole', () => {
    it('deletes the role of the server', async () => {
        const { apiClient, service } = setup();

        await expect(service.deleteRole('srv', 'role-1')).resolves.toBeUndefined();

        expect(apiClient.delete).toHaveBeenCalledWith('/api/v1/servers/srv/roles/role-1');
    });
});

describe('listRolesVersioned', () => {
    it('returns the list and the ETag of its order', async () => {
        const { apiClient, service } = setup();
        apiClient.get.mockResolvedValueOnce({ data: { data: [role] }, headers: { etag: '"v1"' } } as never);

        const versioned = await service.listRolesVersioned('srv');

        expect(apiClient.get).toHaveBeenCalledWith('/api/v1/servers/srv/roles/');
        expect(versioned).toEqual({ roles: [role], etag: '"v1"' });
    });

    it('rejects when the response has no ETag', async () => {
        const { apiClient, service } = setup();
        apiClient.get.mockResolvedValueOnce({ data: { data: [role] }, headers: {} } as never);

        await expect(service.listRolesVersioned('srv')).rejects.toThrow('ETag');
    });
});

describe('reorderRoles', () => {
    it('sends the whole order with the version it was based on', async () => {
        const { apiClient, service } = setup();
        apiClient.put.mockResolvedValueOnce({ data: { data: [role] }, headers: { etag: '"v2"' } } as never);

        const saved = await service.reorderRoles('srv', ['everyone', 'role-1'], '"v1"');

        expect(apiClient.put).toHaveBeenCalledWith(
            '/api/v1/servers/srv/roles/order',
            { role_ids: ['everyone', 'role-1'] },
            { headers: { 'If-Match': '"v1"' } },
        );
        expect(saved).toEqual({ roles: [role], etag: '"v2"' });
    });
});
