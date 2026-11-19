import type { RoleReorderFailure } from './types';

/** What a failed reorder means, by status. */
export const classifyRoleReorderError = (_error: unknown): RoleReorderFailure => {
    throw new Error('not implemented');
};
