import type { Role } from '@discordia/api';
import type { HierarchyActor } from './types';

// Drafts go with the highest role first, like the list the screens show.

/** How many roles at the top are locked for the actor: their highest one and those above it. */
export const lockedRoleCount = (_rolesByHierarchy: readonly Role[], _actor: HierarchyActor): number => {
    throw new Error('not implemented');
};

/** Whether "Reordenar" is offered: MANAGE_ROLES and at least two roles the actor can move. */
export const canOfferReorder = (_roles: readonly Role[], _actor: HierarchyActor): boolean => {
    throw new Error('not implemented');
};

/** The draft with a role moved, or null when the origin or the destination is in the locked zone. */
export const moveRole = (
    _draft: readonly Role[],
    _fromIndex: number,
    _toIndex: number,
    _lockedCount: number,
): Role[] | null => {
    throw new Error('not implemented');
};

/** Whether two orders have the same roles in the same places. */
export const sameOrder = (_a: readonly Role[], _b: readonly Role[]): boolean => {
    throw new Error('not implemented');
};

/** The ids of the draft from the lowest to the highest, for the PUT. */
export const toRoleIds = (_draft: readonly Role[]): string[] => {
    throw new Error('not implemented');
};
