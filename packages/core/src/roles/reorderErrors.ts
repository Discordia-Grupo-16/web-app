import type { RoleReorderFailure } from './types';

/**
 * What a failed reorder means, by status. 403 comes with the backend's reason; 412 is a list that
 * changed meanwhile; in the PUT the only possible 404 is the server's. Anything else, 422 and 428
 * included, is a failure the user cannot fix.
 */
export const classifyRoleReorderError = (error: unknown): RoleReorderFailure => {
    const axiosLike = error as { isAxiosError?: boolean; response?: { status?: number } } | null;
    if (!axiosLike?.isAxiosError) return 'service';
    const status = axiosLike.response?.status;
    // No response at all: the request never reached the gateway.
    if (status === undefined) return 'network';
    if (status === 403) return 'rejected';
    if (status === 412) return 'conflict';
    if (status === 404) return 'server-gone';
    return 'service';
};
