import type { Role } from '@discordia/api';
import { describe, expect, it } from 'vitest';
import { ADMINISTRATOR, KICK_MEMBERS, MANAGE_ROLES, NONE } from '../permissions/permissions';
import { byHierarchy, canManageRole, highestPosition, outranks } from './hierarchy';
import type { HierarchyActor, HierarchyTarget } from './types';

// The same rules as community (ADR-0011, rule 4): to act on someone, or on a role, you have to be
// strictly above. These cases copy community's tests of can_act_on and can_assign_role.

const role = (id: string, position: number, permissions = NONE): Role => ({
    id,
    server_id: 'srv',
    name: id,
    is_default: false,
    permissions,
    permission_names: [],
    position,
    created_at: '2026-10-01T00:00:00Z',
});

const everyone = role('everyone', 0);
const x = role('x', 1, KICK_MEMBERS);
const y = role('y', 2);
const z = role('z', 3, MANAGE_ROLES);
const w = role('w', 4);

const actor = (overrides: Partial<HierarchyActor> = {}): HierarchyActor => ({
    isOwner: false,
    permissions: MANAGE_ROLES,
    roles: [everyone, z],
    ...overrides,
});
const target = (overrides: Partial<HierarchyTarget> = {}): HierarchyTarget => ({
    isOwner: false,
    isSelf: false,
    roles: [everyone, y],
    ...overrides,
});

describe('outranks', () => {
    it('lets the owner act on everyone', () => {
        expect(outranks(actor({ isOwner: true, roles: [everyone] }), target({ roles: [everyone, w] }))).toBe(true);
    });

    it('lets nobody act on the owner', () => {
        expect(outranks(actor({ roles: [everyone, w] }), target({ isOwner: true, roles: [everyone] }))).toBe(false);
    });

    it('lets nobody act on themselves, not even the owner', () => {
        expect(outranks(actor({ isOwner: true }), target({ isSelf: true }))).toBe(false);
    });

    it('is not enough to be at the same height', () => {
        expect(outranks(actor({ roles: [everyone, y] }), target({ roles: [everyone, y] }))).toBe(false);
    });

    it('is enough to be strictly above', () => {
        expect(outranks(actor({ roles: [everyone, x] }), target({ roles: [everyone] }))).toBe(true);
        expect(outranks(actor({ roles: [everyone, z] }), target({ roles: [everyone, y] }))).toBe(true);
    });

    it('offers nothing while the actor roles have not loaded', () => {
        expect(outranks(actor({ roles: [] }), target({ roles: [] }))).toBe(false);
    });
});

describe('canManageRole', () => {
    it('needs MANAGE_ROLES', () => {
        expect(canManageRole(y, actor({ permissions: KICK_MEMBERS }))).toBe(false);
    });

    it('takes ADMINISTRATOR as MANAGE_ROLES', () => {
        expect(canManageRole(y, actor({ permissions: ADMINISTRATOR }))).toBe(true);
    });

    it('lets manage the roles below the highest one', () => {
        expect(canManageRole(y, actor())).toBe(true);
    });

    it('does not let manage the highest role or anything above it', () => {
        expect(canManageRole(z, actor())).toBe(false);
        expect(canManageRole(w, actor())).toBe(false);
    });

    it('lets the owner manage any role', () => {
        expect(canManageRole(w, actor({ isOwner: true, roles: [everyone] }))).toBe(true);
    });

    it('offers nothing while the actor roles have not loaded', () => {
        expect(canManageRole(everyone, actor({ roles: [] }))).toBe(false);
    });
});

describe('highestPosition', () => {
    it('is the position of the highest role', () => {
        expect(highestPosition([x, z, everyone])).toBe(3);
    });

    it('is -1 without roles', () => {
        expect(highestPosition([])).toBe(-1);
    });
});

describe('byHierarchy', () => {
    it('puts the highest role first', () => {
        expect(byHierarchy([everyone, x, z, y]).map(r => r.id)).toEqual(['z', 'y', 'x', 'everyone']);
    });

    it('does not change the list it gets', () => {
        const roles = [everyone, x, y];

        byHierarchy(roles);

        expect(roles.map(r => r.id)).toEqual(['everyone', 'x', 'y']);
    });
});
