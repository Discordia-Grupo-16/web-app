import { useMemo } from 'react';
import type { Role, ServerMember, User } from '@discordia/api';
import { usePublicProfiles } from '../profiles/usePublicProfiles';
import type { MentionCandidate, MentionNames } from './mentions';

/** Who and what can be mentioned in a server, and the names to show for the marks (SCRUM-47). */
export interface MentionDirectory {
    names: MentionNames;
    /** The other members whose name is known, by name. The user is left out: mentioning oneself notifies no one. */
    users: MentionCandidate[];
    roles: MentionCandidate[];
    /** The roles of the user in this server, for `mentionsMe`. */
    myRoleIds: string[];
}

const byLabel = (a: MentionCandidate, b: MentionCandidate) => a.label.localeCompare(b.label, 'es');

/**
 * Builds the directory from what the screen already loads: the members (with their roles) and the
 * roles of the server. Names come from the public profiles, the same source as the authors.
 * `extraUserIds` are users mentioned in the messages on screen who may no longer be members.
 */
export const useMentionDirectory = (
    members: readonly ServerMember[],
    roles: readonly Role[],
    currentUser: Pick<User, 'id' | 'name'> | null,
    extraUserIds: readonly string[] = [],
): MentionDirectory => {
    const me = currentUser?.id ?? null;
    const ids = useMemo(
        () => [...new Set([...members.map((m) => m.user_id), ...extraUserIds])].filter((id) => id !== me),
        [members, extraUserIds, me],
    );
    const profiles = usePublicProfiles(ids);
    const myName = currentUser ? currentUser.name || 'Vos' : undefined;

    return useMemo(() => {
        const roleNames = new Map(roles.map((role) => [role.id.toLowerCase(), role.name]));
        const names: MentionNames = {
            user: (id) => {
                const key = id.toLowerCase();
                if (me !== null && key === me.toLowerCase()) return myName;
                return profiles.get(key)?.name ?? profiles.get(id)?.name ?? undefined;
            },
            role: (id) => roleNames.get(id.toLowerCase()),
        };
        // The user's own profile is never asked for (see `ids`), so they are never offered.
        const users = members
            .flatMap((m): MentionCandidate[] => {
                const name = profiles.get(m.user_id)?.name;
                return name ? [{ id: m.user_id, label: name }] : [];
            })
            .sort(byLabel);
        const roleCandidates = roles.map((role) => ({ id: role.id, label: role.name })).sort(byLabel);
        const myRoleIds = members.find((m) => m.user_id === me)?.roles.map((role) => role.id) ?? [];
        return { names, users, roles: roleCandidates, myRoleIds };
    }, [members, roles, profiles, me, myName]);
};

/** For a text box or a message outside a server: nobody to suggest and no names known. */
export const EMPTY_MENTION_DIRECTORY: MentionDirectory = {
    names: { user: () => undefined, role: () => undefined },
    users: [],
    roles: [],
    myRoleIds: [],
};
