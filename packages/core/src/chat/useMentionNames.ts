import { useMemo } from 'react';
import type { Role, User } from '@discordia/api';
import { usePublicProfiles } from '../profiles/usePublicProfiles';
import { markedIds, type MentionNames } from './mentions';

const NO_ROLES: readonly Pick<Role, 'id' | 'name'>[] = [];

/**
 * The names for the marks of some messages shown outside the chat, like a reported one. Users come
 * from the public profiles (they may no longer be members), the user from the session, and roles
 * from the server's list. Pass `contents` memoized: a new array asks for the profiles again.
 */
export const useMentionNames = (
    contents: readonly string[],
    roles: readonly Pick<Role, 'id' | 'name'>[] = NO_ROLES,
    currentUser: Pick<User, 'id' | 'name'> | null = null,
): MentionNames => {
    const me = currentUser?.id.toLowerCase() ?? null;
    const ids = useMemo(
        () => [...new Set(contents.flatMap((content) => markedIds(content).userIds))].filter((id) => id !== me),
        [contents, me],
    );
    const profiles = usePublicProfiles(ids);
    const myName = currentUser ? currentUser.name || 'Vos' : undefined;

    return useMemo(() => {
        const roleNames = new Map(roles.map((role) => [role.id.toLowerCase(), role.name]));
        return {
            user: (id) => {
                const key = id.toLowerCase();
                if (key === me) return myName;
                return profiles.get(key)?.name ?? profiles.get(id)?.name ?? undefined;
            },
            role: (id) => roleNames.get(id.toLowerCase()),
        };
    }, [roles, profiles, me, myName]);
};
