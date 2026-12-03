import type { Role } from '@discordia/api';
import { describe, expect, it } from 'vitest';
import { KICK_MEMBERS, MANAGE_ROLES, NONE } from '../permissions/permissions';
import { byHierarchy } from './hierarchy';
import { canOfferReorder, lockedRoleCount, moveRole, sameOrder, toRoleIds } from './reorder';
import type { HierarchyActor } from './types';

const role = (id: string, position: number): Role => ({
    id,
    server_id: 'srv',
    name: id,
    is_default: id === 'everyone',
    permissions: NONE,
    permission_names: [],
    position,
    created_at: '2026-10-01T00:00:00Z',
});

const everyone = role('everyone', 0);
const x = role('x', 1);
const y = role('y', 2);
const z = role('z', 3);
const w = role('w', 4);
const all = byHierarchy([everyone, x, y, z, w]);
const ids = (roles: readonly Role[] | null) => roles?.map(r => r.id) ?? null;

const actor = (overrides: Partial<HierarchyActor> = {}): HierarchyActor => ({
    isOwner: false,
    permissions: MANAGE_ROLES,
    roles: [everyone, z],
    ...overrides,
});

describe('lockedRoleCount', () => {
    it('locks the highest role of the actor and the ones above it', () => {
        expect(lockedRoleCount(all, actor())).toBe(2);
    });

    it('locks nothing for the owner', () => {
        expect(lockedRoleCount(all, actor({ isOwner: true, roles: [everyone] }))).toBe(0);
    });

    it('locks everything while the actor roles have not loaded', () => {
        expect(lockedRoleCount(all, actor({ roles: [] }))).toBe(5);
    });
});

describe('canOfferReorder', () => {
    it('is not offered without MANAGE_ROLES', () => {
        expect(canOfferReorder(all, actor({ permissions: KICK_MEMBERS }))).toBe(false);
    });

    it('is not offered with a single role the actor can move', () => {
        expect(canOfferReorder(all, actor({ roles: [everyone, x] }))).toBe(false);
    });

    it('is offered with two roles the actor can move', () => {
        expect(canOfferReorder(all, actor({ roles: [everyone, y] }))).toBe(true);
    });

    it('is offered to the owner with two roles', () => {
        expect(canOfferReorder([everyone, x], actor({ isOwner: true, roles: [everyone] }))).toBe(true);
    });
});

describe('moveRole', () => {
    it('moves a role inside the free zone', () => {
        expect(ids(moveRole(all, 4, 2, 2))).toEqual(['w', 'z', 'everyone', 'y', 'x']);
    });

    it('refuses to move a locked role', () => {
        expect(moveRole(all, 1, 3, 2)).toBeNull();
    });

    it('refuses to drop a role in the locked zone', () => {
        expect(moveRole(all, 2, 1, 2)).toBeNull();
    });

    it('lets anything move when nothing is locked', () => {
        expect(ids(moveRole(all, 4, 0, 0))).toEqual(['everyone', 'w', 'z', 'y', 'x']);
    });

    it('does not change the draft it gets', () => {
        moveRole(all, 4, 2, 2);

        expect(ids(all)).toEqual(['w', 'z', 'y', 'x', 'everyone']);
    });
});

describe('sameOrder and toRoleIds', () => {
    it('compares orders by id', () => {
        expect(sameOrder(all, [...all])).toBe(true);
        expect(sameOrder(all, moveRole(all, 4, 2, 2) ?? [])).toBe(false);
        expect(sameOrder(all, all.slice(1))).toBe(false);
    });

    it('sends the ids from the lowest to the highest', () => {
        expect(toRoleIds(all)).toEqual(['everyone', 'x', 'y', 'z', 'w']);
    });
});
