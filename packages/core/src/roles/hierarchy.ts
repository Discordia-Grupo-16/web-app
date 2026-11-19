import type { Role } from '@discordia/api';
import type { HierarchyActor, HierarchyTarget } from './types';

/** The roles with the highest first. Does not change the list it gets. */
export const byHierarchy = (_roles: readonly Role[]): Role[] => {
    throw new Error('not implemented');
};

/** The position of someone's highest role, or -1 without roles, like community's highest_position. */
export const highestPosition = (_roles: readonly Role[]): number => {
    throw new Error('not implemented');
};

/** Whether the actor can give, take away, edit or delete the role. */
export const canManageRole = (_role: Role, _actor: HierarchyActor): boolean => {
    throw new Error('not implemented');
};

/** Whether the actor is above the target in the hierarchy. */
export const outranks = (_actor: HierarchyActor, _target: HierarchyTarget): boolean => {
    throw new Error('not implemented');
};
