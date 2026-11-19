import type { Role } from '@discordia/api';
import { ADMINISTRATOR, MANAGE_ROLES, hasPermission } from '../permissions/permissions';
import type { HierarchyActor, HierarchyTarget } from './types';

// The same rules as community (ADR-0011, rule 4): to act on a member or on a role you have to be
// strictly above. The backend still decides; these only choose what the screens offer.

/** The roles with the highest first. Does not change the list it gets. */
export const byHierarchy = (roles: readonly Role[]): Role[] =>
    [...roles].sort((a, b) => b.position - a.position || b.id.localeCompare(a.id));

/** The position of someone's highest role, or -1 without roles, like community's highest_position. */
export const highestPosition = (roles: readonly Role[]): number =>
    roles.reduce((highest, role) => Math.max(highest, role.position), -1);

/**
 * Whether the actor can give, take away, edit or delete the role: MANAGE_ROLES (ADMINISTRATOR
 * implies it) and, unless they are the owner, a role strictly below their highest one. While their
 * roles have not loaded nothing is offered.
 */
export const canManageRole = (role: Role, actor: HierarchyActor): boolean => {
    const manages =
        hasPermission(actor.permissions, MANAGE_ROLES) || hasPermission(actor.permissions, ADMINISTRATOR);
    if (!manages) return false;
    if (actor.isOwner) return true;
    if (actor.roles.length === 0) return false;
    return role.position < highestPosition(actor.roles);
};

/**
 * Whether the actor is above the target, which is what expelling, banning and editing someone's
 * roles need. The owner is above everyone, nobody is above the owner, and nobody acts on themselves.
 */
export const outranks = (actor: HierarchyActor, target: HierarchyTarget): boolean => {
    if (target.isSelf || target.isOwner) return false;
    if (actor.isOwner) return true;
    if (actor.roles.length === 0) return false;
    return highestPosition(actor.roles) > highestPosition(target.roles);
};
