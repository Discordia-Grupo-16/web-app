import type { AxiosInstance, GenericAbortSignal } from 'axios';
import type { AdminUser, AdminUserListResponse, ListAdminUsersParams, AdminServer, AdminServerListResponse, AdminServerListQuery, Incident, IncidentListResponse, CreateIncidentRequest } from './types';

// Drops what carries no filter: undefined keys and a blank search. The backend treats a blank
// search as "no filter" too, but not sending it keeps the URL and the request log clean.
const cleanParams = (params: ListAdminUsersParams): ListAdminUsersParams => {
    const cleaned: ListAdminUsersParams = {};
    if (params.search !== undefined && params.search.trim() !== '') cleaned.search = params.search;
    if (params.status !== undefined) cleaned.status = params.status;
    if (params.limit !== undefined) cleaned.limit = params.limit;
    if (params.offset !== undefined) cleaned.offset = params.offset;
    return cleaned;
};

export const createAdminUserService = (apiClient: AxiosInstance) => ({
    // Resolves to the whole body ({ data, meta }): the screen needs meta.total to paginate.
    async listUsers(params: ListAdminUsersParams = {}, signal?: GenericAbortSignal): Promise<AdminUserListResponse> {
        const { data } = await apiClient.get<AdminUserListResponse>('/api/v1/admin/users', {
            params: cleanParams(params),
            signal,
        });
        return data;
    },

    // Resolves to the updated user (unwrapped from { data }): the screen reloads the list from it.
    async suspendUser(userId: string): Promise<AdminUser> {
        const res = await apiClient.post<{ data: AdminUser }>(`/api/v1/admin/users/${userId}/suspension`);
        return res.data.data;
    },

    // Same resource as suspendUser, opposite verb: DELETE lifts the suspension.
    async reactivateUser(userId: string): Promise<AdminUser> {
        const res = await apiClient.delete<{ data: AdminUser }>(`/api/v1/admin/users/${userId}/suspension`);
        return res.data.data;
    },
});

const cleanServerParams = (params: AdminServerListQuery): AdminServerListQuery => {
    const cleaned: AdminServerListQuery = {};
    if (params.search !== undefined && params.search.trim() !== '') cleaned.search = params.search;
    if (params.limit !== undefined) cleaned.limit = params.limit;
    if (params.offset !== undefined) cleaned.offset = params.offset;
    return cleaned;
};

export const createAdminServerService = (apiClient: AxiosInstance) => ({
    async listServers(params: AdminServerListQuery = {}, signal?: GenericAbortSignal): Promise<AdminServerListResponse> {
        const { data } = await apiClient.get<AdminServerListResponse>('/api/v1/admin/servers', {
            params: cleanServerParams(params),
            signal,
        });
        return data;
    },
    async suspendServer(serverId: string): Promise<AdminServer> {
        const { data } = await apiClient.post<AdminServer>(`/api/v1/admin/servers/${serverId}/suspension`);
        return data;
    },
    async reactivateServer(serverId: string): Promise<AdminServer> {
        const { data } = await apiClient.delete<AdminServer>(`/api/v1/admin/servers/${serverId}/suspension`);
        return data;
    },
    async deleteServer(serverId: string): Promise<void> {
        await apiClient.delete(`/api/v1/admin/servers/${serverId}`);
    }
});

export const createIncidentService = (apiClient: AxiosInstance) => ({
    async listIncidents(params: { limit?: number; offset?: number } = {}, signal?: GenericAbortSignal): Promise<IncidentListResponse> {
        const { data } = await apiClient.get<IncidentListResponse>('/api/v1/incidents/admin', { params, signal });
        return data;
    },
    async createIncident(body: CreateIncidentRequest): Promise<Incident> {
        const { data } = await apiClient.post<{ data: Incident }>('/api/v1/incidents', body);
        return data.data;
    },
    async resolveIncident(incidentId: string): Promise<Incident> {
        const { data } = await apiClient.delete<{ data: Incident }>(`/api/v1/incidents/${incidentId}`);
        return data.data;
    },
});

/** Public incident feed for signed-in platform users. */
export const createPublicIncidentService = (apiClient: AxiosInstance) => ({
    async listOpenIncidents(params: { limit?: number; offset?: number } = {}, signal?: GenericAbortSignal): Promise<IncidentListResponse> {
        const { data } = await apiClient.get<IncidentListResponse>('/api/v1/incidents', { params, signal });
        return data;
    },
});
