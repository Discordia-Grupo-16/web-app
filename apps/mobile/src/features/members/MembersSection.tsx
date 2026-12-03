import { useState, type ReactNode } from 'react';
import { Text, TouchableOpacity, View } from 'react-native';
import { useRouter } from 'expo-router';
import { PERMISSION_COPY, authorView, useAuth, usePublicProfiles, type PresenceMap } from '@discordia/core';
import type { Role, ServerMember } from '@discordia/api';
import { MemberAvatar } from './MemberAvatar';
import { BanMemberDialog } from './BanMemberDialog';
import { KickMemberDialog } from './KickMemberDialog';
import { MemberRolesModal } from './MemberRolesModal';

interface MembersSectionProps {
  serverId: string;
  members: ServerMember[];
  /** Status of who is not offline (SCRUM-27). Null or absent: not known yet, no dot is drawn. */
  presence?: PresenceMap | null;
  roles: Role[];
  ownerId: string | undefined;
  canManage: boolean;
  canKick: boolean;
  canBan: boolean;
  onRolesChange: (userId: string, roles: Role[]) => void;
  onMemberKicked: (userId: string) => void;
  onMemberBanned: (userId: string) => void;
  /** Extra actions drawn at the end of each row, such as transferring the ownership. */
  renderMemberActions?: (member: ServerMember) => ReactNode;
  /** A 404 when giving or taking a role: the lists are out of date (SCRUM-64). */
  onStale?: () => void;
}

export function MembersSection({
  serverId,
  members,
  presence,
  roles,
  ownerId,
  canManage,
  canKick,
  canBan,
  onRolesChange,
  onMemberKicked,
  onMemberBanned,
  renderMemberActions,
  onStale,
}: MembersSectionProps) {
  const { user } = useAuth();
  const router = useRouter();
  const [editing, setEditing] = useState<string | null>(null);
  const [kicking, setKicking] = useState<string | null>(null);
  const [banning, setBanning] = useState<string | null>(null);

  // `community` only returns ids: the names are `identity`'s, resolved in one request.
  const profiles = usePublicProfiles(members.map(member => member.user_id));

  const viewOf = (userId: string) => authorView(userId, user, profiles.get(userId));
  const nameOf = (userId: string) => viewOf(userId).name;

  const editingMember = members.find(m => m.user_id === editing);

  return (
    <>
      <View className="flex-row items-center justify-between px-1 mt-2">
        <Text className="text-[#8e9297] text-xs font-semibold uppercase tracking-widest">
          {PERMISSION_COPY.membersTitle(members.length)}
        </Text>
      </View>

      {members.map((rowMember) => {
        const { user_id, roles: memberRoles } = rowMember;
        const isOwner = user_id === ownerId;
        // The highest role is the one that names the member in the list: it is the one the
        // backend's hierarchy uses, and the list comes ordered by position.
        const topRole = memberRoles.at(-1);

        return (
          <View
            key={user_id}
            className="bg-[#2c2f33] rounded-lg px-4 py-3 flex-row items-center"
          >
            {/* El nombre abre el perfil público, igual que en la web. El lápiz
                va aparte, para que las dos acciones no compitan por el mismo
                toque. */}
            <TouchableOpacity
              onPress={() =>
                // The server goes along so the profile can say whether the member is online.
                router.push({ pathname: '/user/[userId]', params: { userId: user_id, serverId } })
              }
              className="flex-row items-center flex-1 min-w-0"
            >
              <MemberAvatar
                name={nameOf(user_id)}
                avatarUrl={viewOf(user_id).avatarUrl}
                status={presence ? (presence.get(user_id) ?? 'offline') : null}
              />
              {isOwner && (
                <Text
                  className="text-[#faa61a] text-sm mr-1"
                  accessibilityLabel={PERMISSION_COPY.ownerMark}
                >
                  👑
                </Text>
              )}
              <Text className="text-[#dcddde] text-sm flex-1" numberOfLines={1}>
                {nameOf(user_id)}
              </Text>
              {topRole && <Text className="text-[#72767d] text-xs ml-2">{topRole.name}</Text>}
            </TouchableOpacity>

            {/* El dueño nunca es blanco: el backend lo rechaza, porque nadie está
                por encima suyo en la jerarquía. */}
            {canManage && !isOwner && (
              <TouchableOpacity
                onPress={() => setEditing(user_id)}
                accessibilityLabel={PERMISSION_COPY.editMemberRoles(nameOf(user_id))}
                className="pl-3"
              >
                <Text className="text-[#8e9297] text-xs">Roles ›</Text>
              </TouchableOpacity>
            )}

            {/* Tampoco uno mismo: el backend lo rechaza, porque nadie está
                estrictamente por encima de sí mismo. */}
            {canKick && !isOwner && user_id !== user?.id && (
              <TouchableOpacity
                onPress={() => setKicking(user_id)}
                accessibilityLabel={PERMISSION_COPY.kickMember(nameOf(user_id))}
                className="pl-3"
              >
                {/* Ámbar y no rojo: expulsar es menos grave que banear, y la web
                    lo distingue igual. */}
                <Text className="text-[#faa61a] text-xs">Expulsar ›</Text>
              </TouchableOpacity>
            )}

            {canBan && !isOwner && user_id !== user?.id && (
              <TouchableOpacity
                onPress={() => setBanning(user_id)}
                accessibilityLabel={PERMISSION_COPY.banMember(nameOf(user_id))}
                className="pl-3"
              >
                {/* Con la flecha como "Roles ›": las dos acciones de la fila abren
                    un modal, y el ícono de la web no tiene equivalente acá. */}
                <Text className="text-[#ed4245] text-xs">Banear ›</Text>
              </TouchableOpacity>
            )}

            {renderMemberActions?.(rowMember)}
          </View>
        );
      })}

      {editingMember && (
        <MemberRolesModal
          visible
          serverId={serverId}
          member={editingMember}
          memberName={nameOf(editingMember.user_id)}
          roles={roles}
          onClose={() => setEditing(null)}
          onRolesChange={onRolesChange}
          onStale={onStale}
        />
      )}

      {kicking && (
        <KickMemberDialog
          visible
          serverId={serverId}
          userId={kicking}
          memberName={nameOf(kicking)}
          onClose={() => setKicking(null)}
          onKicked={onMemberKicked}
        />
      )}

      {banning && (
        <BanMemberDialog
          visible
          serverId={serverId}
          userId={banning}
          memberName={nameOf(banning)}
          onClose={() => setBanning(null)}
          onBanned={onMemberBanned}
        />
      )}
    </>
  );
}
