import type { Role } from '@discordia/api';

/**
 * The fixed palette of role colors: 12 colors that read well on #2f3136, the dark background of
 * both apps. Changing it changes the color of every role for everyone.
 */
export const ROLE_COLORS: readonly string[] = [
    '#5865f2',
    '#3ba55d',
    '#faa61a',
    '#ed4245',
    '#eb459e',
    '#1abc9c',
    '#e67e22',
    '#9b59b6',
    '#3498db',
    '#f1c40f',
    '#2ecc71',
    '#e91e63',
];

/** FNV-1a over the characters of the text: stable, and with no dependency. */
const hash = (text: string): number => {
    let value = 0x811c9dc5;
    for (let i = 0; i < text.length; i++) {
        value ^= text.charCodeAt(i);
        value = Math.imul(value, 0x01000193);
    }
    return value >>> 0;
};

/**
 * The color of a role (SCRUM-65, Reordenar jerarquía de roles). It depends only on the id, so it is
 * the same on every screen, on web and mobile and for everyone, and it does not change when the
 * role is reordered or renamed. Two roles can share a color.
 */
export const roleColor = (role: Pick<Role, 'id'>): string => ROLE_COLORS[hash(role.id) % ROLE_COLORS.length];
