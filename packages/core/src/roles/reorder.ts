import type { Role } from '@discordia/api';
import { ADMINISTRATOR, MANAGE_ROLES, hasPermission } from '../permissions/permissions';
import { highestPosition } from './hierarchy';
import type { HierarchyActor } from './types';

// Drafts go with the highest role first, like the list the screens show.

/**
 * How many roles at the top are locked for the actor: their highest one and those above it (CA2 of
 * SCRUM-65, Reordenar jerarquía de roles). None for the owner; all of them while the actor roles
 * have not loaded, so nothing can be moved by mistake.
 */
export const lockedRoleCount = (rolesByHierarchy: readonly Role[], actor: HierarchyActor): number => {
    if (actor.isOwner) return 0;
    const highest = highestPosition(actor.roles);
    if (highest < 0) return rolesByHierarchy.length;
    return rolesByHierarchy.filter(role => role.position >= highest).length;
};

/** Whether "Reordenar" is offered: MANAGE_ROLES and at least two roles the actor can move. */
export const canOfferReorder = (roles: readonly Role[], actor: HierarchyActor): boolean => {
    const manages =
        hasPermission(actor.permissions, MANAGE_ROLES) || hasPermission(actor.permissions, ADMINISTRATOR);
    if (!manages) return false;
    return roles.length - lockedRoleCount(roles, actor) >= 2;
};

/**
 * The draft with a role moved, or null when the origin or the destination is in the locked zone:
 * the app puts the role back where it was. Does not change the draft it gets.
 */
export const moveRole = (
    draft: readonly Role[],
    fromIndex: number,
    toIndex: number,
    lockedCount: number,
): Role[] | null => {
    const inside = (index: number) => index >= 0 && index < draft.length;
    if (!inside(fromIndex) || !inside(toIndex)) return null;
    if (fromIndex < lockedCount || toIndex < lockedCount) return null;
    const next = [...draft];
    const [moved] = next.splice(fromIndex, 1);
    next.splice(toIndex, 0, moved);
    return next;
};

/** Whether two orders have the same roles in the same places. */
export const sameOrder = (a: readonly Role[], b: readonly Role[]): boolean =>
    a.length === b.length && a.every((role, index) => role.id === b[index].id);

/** The ids of the draft from the lowest to the highest, for the PUT. */
export const toRoleIds = (draft: readonly Role[]): string[] => draft.map(role => role.id).reverse();
