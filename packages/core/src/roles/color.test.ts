import type { Role } from '@discordia/api';
import { describe, expect, it } from 'vitest';
import { ROLE_COLORS, roleColor } from './color';

const role = (id: string, overrides: Partial<Role> = {}): Role => ({
    id,
    server_id: 'srv',
    name: 'Moderador',
    is_default: false,
    permissions: 0,
    permission_names: [],
    position: 1,
    created_at: '2026-10-01T00:00:00Z',
    ...overrides,
});

const ids = Array.from({ length: 40 }, (_, i) => `3f1c9a0e-5b7d-4c2a-9e1f-${String(i).padStart(12, '0')}`);

describe('roleColor', () => {
    it('always picks a color of the palette', () => {
        for (const id of ids) expect(ROLE_COLORS).toContain(roleColor(role(id)));
    });

    it('gives the same id the same color', () => {
        expect(roleColor(role(ids[0]))).toBe(roleColor(role(ids[0])));
    });

    it('does not depend on the position, the name or the permissions', () => {
        const before = roleColor(role(ids[3]));

        expect(roleColor(role(ids[3], { position: 9, name: 'Otro', permissions: 255 }))).toBe(before);
    });

    it('spreads different ids over more than one color', () => {
        expect(new Set(ids.map(id => roleColor(role(id)))).size).toBeGreaterThan(1);
    });

    it('has twelve different colors', () => {
        expect(new Set(ROLE_COLORS).size).toBe(12);
    });
});
