import { useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Image, ScrollView, Text, TouchableOpacity, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useLocalSearchParams, useRouter } from 'expo-router';
import type { Channel, ServerMember } from '@discordia/api';
import {
  BAN_MEMBERS,
  CREATE_INVITE,
  KICK_MEMBERS,
  MANAGE_CHANNELS,
  MANAGE_ROLES,
  MANAGE_SERVER,
  MODERATE_MEMBERS,
  NONE,
  OWNERSHIP_TEXTS,
  PERMISSION_COPY,
  REPORT_TEXTS,
  UNAVAILABLE_USER_NAME,
  VIEW_AUDIT_LOG,
  VIEW_CHANNEL,
  hasPermission,
  rolesOfMember,
  useAuth,
  useOutgoingOwnershipTransfer,
  usePresence,
  usePublicProfiles,
  useReportSummary,
  useVoice,
  useServerVoiceRoster,
  useVoiceCallParticipants,
  useVoiceRosterViews,
  type RoleDeletionActor,
  type VoiceParticipant,
} from '@discordia/core';
import { presenceService, voiceService } from '@/shared/api';
import { AuditLogRow } from '@/features/auditLog';
import { ChannelSection } from '@/features/channels';
import { InvitationsSection } from '@/features/invitations';
import { ServerNotificationButton } from '@/features/notifications';
import { BansSection, MembersSection, useBans, useMembers } from '@/features/members';
import { dismissedRejections, OutgoingTransferNotice, TransferOwnershipDialog } from '@/features/ownership';
import { ReportSheet, ReportsSection } from '@/features/reports';
import { RolesSection, useRoles } from '@/features/roles';
import { BannedWordsModal, DeleteServerModal, EditServerModal, ServerActions, useServerDetails } from '@/features/servers';
import { VoiceCallParticipantList, VoiceParticipantList } from '@/features/voice';
import { ownershipSource, reportSource } from '@/shared/api';
import { useLiveRefresh } from '@/shared/hooks/useLiveRefresh';
import { newClientId } from '@/shared/ids/newClientId';
import { SectionHeader } from '@/shared/ui/SectionHeader';

const NO_PARTICIPANTS: VoiceParticipant[] = [];

interface ProposeDialogProps {
  toUserId: string;
  serverName: string;
  transfer: ReturnType<typeof useOutgoingOwnershipTransfer>;
  onClose: () => void;
}

// Mounted only while proposing, so the recipient's profile is asked for only then.
function ProposeDialog({ toUserId, serverName, transfer, onClose }: ProposeDialogProps) {
  const profile = usePublicProfiles([toUserId]).get(toUserId);
  const toName = profile === undefined ? OWNERSHIP_TEXTS.loadingName : (profile?.name ?? UNAVAILABLE_USER_NAME);

  return (
    <TransferOwnershipDialog
      visible
      toName={toName}
      serverName={serverName}
      busy={transfer.busy === 'proposing'}
      error={transfer.error}
      onConfirm={async () => {
        if (await transfer.propose(toUserId)) onClose();
      }}
      onRetry={transfer.retry}
      onClose={() => {
        transfer.dismissError();
        onClose();
      }}
    />
  );
}

interface UserReportSheetProps {
  serverId: string;
  userId: string;
  serverName: string;
  onClose: () => void;
  onAccessLost: () => void;
}

// Mounted only while reporting, so the member's profile is asked for only then.
function UserReportSheet({ serverId, userId, serverName, onClose, onAccessLost }: UserReportSheetProps) {
  const profile = usePublicProfiles([userId]).get(userId);
  return (
    <ReportSheet
      source={reportSource}
      target={{ type: 'user', serverId, userId }}
      targetName={profile?.name ?? UNAVAILABLE_USER_NAME}
      serverName={serverName}
      newClientReportId={newClientId}
      onClose={onClose}
      onAccessLost={onAccessLost}
    />
  );
}

export default function ServerScreen() {
  const { serverId } = useLocalSearchParams<{ serverId: string }>();
  const { user } = useAuth();
  const {
    server,
    loading: loadingServer,
    updateChannels,
    updateCategories,
    updateServer,
    setLeaving,
    reload: reloadServer,
  } = useServerDetails(serverId);
  const router = useRouter();
  const [showSettings, setShowSettings] = useState(false);
  const [showBannedWords, setShowBannedWords] = useState(false);
  const [showDeleteServer, setShowDeleteServer] = useState(false);
  const {
    roles,
    loading: loadingRoles,
    addRole,
    updateRole,
    reload: reloadRoles,
    removeRole,
    replaceRoles,
  } = useRoles(serverId);
  const {
    members,
    loading: loadingMembers,
    setMemberRoles,
    removeMember,
    reload: reloadMembers,
  } = useMembers(serverId);
  // Any member may see it, like the member list: it does not ask for VIEW_CHANNEL (SCRUM-27).
  const presence = usePresence(serverId, presenceService.getServerPresence);

  // Leaving is not a permission but a condition: the owner cannot leave their own server, they
  // transfer it or delete it first. That is why this is still an ownership check and not a bit.
  // Up here because the ownership hook cannot go after the early return.
  const isOwner = !!user && server?.owner_id === user.id;

  // Only the owner transfers the ownership, whatever its permissions (SCRUM-35).
  const transfer = useOutgoingOwnershipTransfer({
    source: ownershipSource,
    dismissedRejections,
    serverId,
    isOwner,
  });
  useLiveRefresh({ resources: ['ownershipTransfers'], serverId, refresh: transfer.reload });
  const [proposingTo, setProposingTo] = useState<string | null>(null);
  const [reportingUser, setReportingUser] = useState<string | null>(null);

  // Moderators see the reports and their counter (MODERATE_MEMBERS, which ADMINISTRATOR and the
  // owner include). Without it the hook asks for nothing and nothing is drawn. Up here because a
  // hook cannot go after the early return.
  const canModerate = hasPermission(server?.my_permissions ?? NONE, MODERATE_MEMBERS);
  const canViewAuditLog = hasPermission(server?.my_permissions ?? NONE, VIEW_AUDIT_LOG);
  const reportSummary = useReportSummary({ source: reportSource, serverId, enabled: canModerate });
  useLiveRefresh({ resources: ['reports'], serverId, refresh: reportSummary.reload });
  const scrollRef = useRef<ScrollView>(null);
  const membersY = useRef(0);

  // The recipient left between opening the list and confirming: the list is out of date.
  const transferError = transfer.error?.kind;
  useEffect(() => {
    if (transferError === 'not-member') reloadMembers();
  }, [transferError, reloadMembers]);

  // Up here and not with the other permissions because a hook cannot go after the early return.
  // The same bit bans and revokes (ADR-0011); without it the hook does not even ask.
  const canBan = hasPermission(server?.my_permissions ?? NONE, BAN_MEMBERS);

  // Who deletes a role (SCRUM-64): their own roles come from their row in the member list. Up
  // here because a hook cannot go after the early return.
  const myPermissions = server?.my_permissions ?? NONE;
  const roleDeletionActor = useMemo<RoleDeletionActor>(
    () => ({ isOwner, permissions: myPermissions, roles: rolesOfMember(members, user?.id) }),
    [isOwner, myPermissions, members, user?.id],
  );
  const {
    bans,
    loading: loadingBans,
    error: bansError,
    removeBan,
    reload: reloadBans,
  } = useBans(serverId, canBan);
  const { call } = useVoice();
  const callChannelId = call.status === 'connected' ? call.channel.id : null;
  const callParticipants = useVoiceCallParticipants(call.status === 'connected' ? call.participants : NO_PARTICIPANTS);
  // Who is in the other voice channels, without being in the call (SCRUM-54). Without the server
  // loaded or without VIEW_CHANNEL (the backend answers 403) the hook gets no server and does not
  // ask. Coming back from the background needs nothing here: RealtimeProvider closes the socket
  // and reopens it, and the hook asks again on that reconnection.
  const roster = useServerVoiceRoster(
    server && hasPermission(server.my_permissions ?? NONE, VIEW_CHANNEL) ? serverId : undefined,
    voiceService.getServerVoiceParticipants,
  );
  const rosterViews = useVoiceRosterViews(roster);
  // The channel of the call shows LiveKit's list: it is instant and has the mute and who is speaking
  // (W14 and S7). The rest show the roster of `chat`, which does not know who is speaking, only when
  // someone is in it. Another server does not list the call's channel.
  const renderBelowChannel = (channel: Channel) => {
    if (channel.id === callChannelId) return <VoiceCallParticipantList participants={callParticipants} />;
    const connected = rosterViews.get(channel.id);
    return connected?.length ? <VoiceParticipantList participants={connected} /> : null;
  };

  if (loadingServer || loadingRoles || loadingMembers || !server) {
    return (
      <View className="flex-1 items-center justify-center bg-[#23272a]">
        <ActivityIndicator color="#7289da" />
      </View>
    );
  }

  // What the caller can do comes resolved from `community` (ADR-0011).
  const permissions = server.my_permissions ?? NONE;
  const canManageChannels = hasPermission(permissions, MANAGE_CHANNELS);
  const canManageRoles = hasPermission(permissions, MANAGE_ROLES);

  const canManageServer = hasPermission(permissions, MANAGE_SERVER);
  const canModerateMembers = hasPermission(permissions, MODERATE_MEMBERS);

    const pending = transfer.view.kind === 'pending';
    // Anyone can report another member; only the owner transfers the server.
    const renderMemberActions = (member: ServerMember) =>
      member.user_id === user?.id ? null : (
        <>
          <TouchableOpacity
            onPress={() => setReportingUser(member.user_id)}
            accessibilityLabel={REPORT_TEXTS.action}
            className="pl-3 justify-center"
            style={{ minHeight: 44, minWidth: 44, alignItems: 'center' }}
          >
            <Text className="text-[#faa61a] text-base">⚑</Text>
          </TouchableOpacity>
          {isOwner && (
            <TouchableOpacity
              onPress={() => setProposingTo(member.user_id)}
              disabled={pending}
              accessibilityLabel={OWNERSHIP_TEXTS.transfer}
              accessibilityState={{ disabled: pending }}
              className="pl-3"
              style={{ opacity: pending ? 0.5 : 1 }}
            >
              <Text className="text-[#7289da] text-xs">Transferir ›</Text>
            </TouchableOpacity>
          )}
        </>
      );

    return (
      <SafeAreaView className="flex-1 bg-[#23272a]" edges={['bottom']}>
        {server.banner_url && (
          <Image
            source={{ uri: server.banner_url }}
            style={{ width: '100%', height: 120 }}
            resizeMode="cover"
          />
        )}
        <ScrollView ref={scrollRef} contentContainerStyle={{ padding: 16, gap: 12 }}>
        {hasPermission(permissions, VIEW_CHANNEL) ? (
          <ChannelSection
            serverId={server.id}
            channels={server.channels}
            categories={server.categories}
            canManage={canManageChannels}
            onChannelsChange={updateChannels}
            onCategoriesChange={updateCategories}
            renderBelowChannel={renderBelowChannel}
          />
        ) : (
          // `community` no manda los canales sin VIEW_CHANNEL, así que la
          // sección quedaría vacía sin explicar nada.
          <Text className="text-[#99aab5] text-xs px-1">{PERMISSION_COPY.noViewChannel}</Text>
        )}
        <RolesSection
          serverId={server.id}
          roles={roles}
          members={members}
          ownerId={server.owner_id}
          canManage={canManageRoles}
          onRoleCreated={addRole}
          onRoleUpdated={updateRole}
          actor={roleDeletionActor}
          onRoleDeleted={roleId => {
            removeRole(roleId);
            // The role also leaves the roles of every member that had it.
            reloadMembers();
          }}
          onRolesReloaded={replaceRoles}
          onServerGone={() => router.back()}
          onRolesReordered={reordered => {
            replaceRoles(reordered);
            // The roles of every member come ordered by position, and with them who is above
            // whom.
            reloadMembers();
          }}
        />
        <View onLayout={event => (membersY.current = event.nativeEvent.layout.y)}>
          <OutgoingTransferNotice
            view={transfer.view}
            busy={transfer.busy === 'cancelling'}
            onCancel={() => void transfer.cancel()}
            onDismissRejection={transfer.dismissRejection}
          />
          <MembersSection
            serverId={server.id}
            members={members}
            presence={presence}
            roles={roles}
            ownerId={server.owner_id}
            canManage={canManageRoles}
            canKick={hasPermission(permissions, KICK_MEMBERS)}
            canBan={canBan}
            canModerate={hasPermission(permissions, MODERATE_MEMBERS)}
            onRolesChange={setMemberRoles}
            onMemberKicked={removeMember}
            onMemberBanned={userId => {
              removeMember(userId);
              // Without this the new ban would only show up with the next poll.
              reloadBans();
            }}
            onMuteChanged={reloadMembers}
            renderMemberActions={renderMemberActions}
            onStale={() => {
              reloadRoles();
              reloadMembers();
            }}
            actor={roleDeletionActor}
          />
        </View>
        {/* The title is drawn here and not by any of its rows: they depend on different bits, and
            whoever may see only one of them still sees the section. */}
        {(canModerate || canViewAuditLog) && (
          <View>
            <SectionHeader title={REPORT_TEXTS.sectionTitle} canManage={false} onAdd={() => {}} />
            {canModerate && (
              <ReportsSection
                pendingGroups={reportSummary.pendingGroups}
                onOpen={() => router.push({ pathname: '/server/[serverId]/reports', params: { serverId: server.id } })}
              />
            )}
            {canViewAuditLog && (
              <AuditLogRow
                onOpen={() => router.push({ pathname: '/server/[serverId]/audit-log', params: { serverId: server.id } })}
              />
            )}
          </View>
        )}
        {/* Not part of the spinner above: the bans only start loading once the server says
            the caller has the bit, and showing the spinner a second time would blink the
            screen. The section waits on its own instead. */}
        {canBan && !loadingBans && (
          <BansSection
            serverId={server.id}
            bans={bans}
            error={bansError}
            onBanRevoked={removeBan}
          />
        )}
        <InvitationsSection serverId={server.id} canManage={hasPermission(permissions, CREATE_INVITE)} />
        {/* Any member chooses how the server notifies them (SCRUM-77, SCRUM-78). */}
        <ServerNotificationButton serverId={server.id} serverName={server.name} />
        {/* The owner who is the only member has nobody to transfer the server to, so "Abandonar"
            would be a dead end (CA2 of "Abandonar servidor": transfer or delete first). */}
        {(!isOwner || members.length > 1) && (
          <ServerActions
            server={server}
            isOwner={isOwner}
            onLeavingChange={setLeaving}
            pendingTransferTo={transfer.view.kind === 'pending' ? transfer.view.toName : null}
            onTransferRequested={() => scrollRef.current?.scrollTo({ y: membersY.current, animated: true })}
          />
        )}
          {(canModerateMembers || canManageServer) && (
            <View className="mt-2 flex-row gap-3">
              {canModerateMembers && (
                <TouchableOpacity
                  onPress={() => setShowBannedWords(true)}
                  accessibilityRole="button"
                  accessibilityLabel="Administrar palabras baneadas"
                  className="flex-1 bg-[#2c2f33] py-3 rounded-xl items-center border border-[#7289da]"
                >
                  <Text className="text-[#7289da] font-bold">🚫 Palabras baneadas</Text>
                </TouchableOpacity>
              )}
              {canManageServer && (
                <TouchableOpacity
                  onPress={() => setShowSettings(true)}
                  accessibilityRole="button"
                  accessibilityLabel="Configuración del servidor"
                  className="flex-1 bg-[#2c2f33] py-3 rounded-xl items-center border border-[#7289da]"
                >
                  <Text className="text-[#7289da] font-bold">⚙ Configuración</Text>
                </TouchableOpacity>
              )}
            </View>
          )}
          {isOwner && (
            <TouchableOpacity
              onPress={() => setShowDeleteServer(true)}
              accessibilityRole="button"
              accessibilityLabel="Eliminar servidor"
              className="mt-2 bg-[#2c2f33] py-3 rounded-xl items-center border border-[#ed4245]"
            >
              <Text className="text-[#ed4245] font-bold">🗑 Eliminar servidor</Text>
            </TouchableOpacity>
          )}
        </ScrollView>
        {showSettings && (
          <EditServerModal
            server={server}
            onClose={() => setShowSettings(false)}
            onUpdated={updated => { updateServer(updated); setShowSettings(false); }}
          />
        )}
        {reportingUser && (
          <UserReportSheet
            serverId={server.id}
            userId={reportingUser}
            serverName={server.name}
            onClose={() => setReportingUser(null)}
            onAccessLost={reloadServer}
          />
        )}
        {showBannedWords && canModerateMembers && (
          <BannedWordsModal
            serverId={server.id}
            onClose={() => setShowBannedWords(false)}
          />
        )}
        {proposingTo && (
          <ProposeDialog
            toUserId={proposingTo}
            serverName={server.name}
            transfer={transfer}
            onClose={() => setProposingTo(null)}
          />
        )}
        {showDeleteServer && (
          <DeleteServerModal
            serverId={server.id}
            serverName={server.name}
            onClose={() => setShowDeleteServer(false)}
          />
        )}
    </SafeAreaView>
  );
}
