export type AdminUserStatus = 'active' | 'suspended';

export interface AdminUser {
    id: string;
    email: string;
    name: string;
    role: 'user' | 'staff';
    status: AdminUserStatus;
    createdAt: string;
}

export interface PaginationMeta {
    total: number;
    limit: number;
    offset: number;
}

export interface AdminUserListResponse {
    data: AdminUser[];
    meta: PaginationMeta;
}

export interface ListAdminUsersParams {
    search?: string;
    status?: AdminUserStatus;
    limit?: number;
    offset?: number;
}

export interface AdminServer {
    id: string;
    name: string;
    memberCount: number;
    createdAt: string;
    is_suspended: boolean;
}

export interface AdminServerListResponse {
    data: AdminServer[];
    meta: PaginationMeta;
}

export interface AdminServerListQuery {
    search?: string;
    limit?: number;
    offset?: number;
}

export type IncidentType = 'degraded' | 'maintenance' | 'outage' | 'info';
export type IncidentService = 'identity' | 'community' | 'chat' | 'api-gateway';

export interface Incident {
    id: string;
    title: string;
    description: string;
    affected_services: IncidentService[];
    type: IncidentType;
    created_at: string;
    resolved: boolean;
    resolved_at: string | null;
}

export interface IncidentListResponse {
    data: Incident[];
    meta: PaginationMeta;
}

export interface CreateIncidentRequest {
    title: string;
    description: string;
    affected_services: IncidentService[];
    type: IncidentType;
}
