import { useEffect, useMemo, useRef, useState } from 'react';
import { useMatch, useNavigate, useParams } from 'react-router-dom';
import { ArrowRightLeft, Flag } from 'lucide-react';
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
    VIEW_AUDIT_LOG,
    VIEW_CHANNEL,
    hasPermission,
    rolesOfMember,
    useAuth,
    useOutgoingOwnershipTransfer,
    usePublicProfiles,
    useReportSummary,
    UNAVAILABLE_USER_NAME,
    useVoice,
    useServerVoiceRoster,
    usePresence,
    useVoiceCallParticipants,
    useVoiceRosterViews,
    type RoleDeletionActor,
    type VoiceParticipant,
} from '@discordia/core';
import { BannedWordsModal } from '@/features/servers/BannedWordsModal';
import { presenceService, voiceService } from '@/shared/api';
import { AuditLogNavLink } from '@/features/auditLog';
import { ChannelList } from '@/features/channels';
import { BansSection, MembersSection, useBans, useMembers } from '@/features/members';
import { InviteButton } from '@/features/invitations';
import { ServerNotificationButton } from '@/features/notifications';
import { dismissedRejections, OutgoingTransferNotice, TransferOwnershipDialog } from '@/features/ownership';
import { ReportDialog, ReportsNavSection } from '@/features/reports';
import { RolesSection, useRoles } from '@/features/roles';
import { DeleteServerModal, EditServerModal, LeaveServerButton, ServerHeader, useCurrentServer } from '@/features/servers';
import { VoiceCallParticipantList, VoiceParticipantList } from '@/features/voice';
import { ownershipSource, reportSource } from '@/shared/api';
import { useLiveRefresh } from '@/shared/hooks/useLiveRefresh';
import { ModerationSection } from './ModerationSection';
import { newClientId } from '@/shared/ids/newClientId';

const NO_PARTICIPANTS: VoiceParticipant[] = [];

interface ProposeDialogProps {
    toUserId: string;
    serverName: string;
    transfer: ReturnType<typeof useOutgoingOwnershipTransfer>;
    onClose: () => void;
}

// Mounted only while proposing, so the recipient's profile is asked for only then.
const ProposeDialog = ({ toUserId, serverName, transfer, onClose }: ProposeDialogProps) => {
    const profile = usePublicProfiles([toUserId]).get(toUserId);
    const toName =
        profile === undefined ? OWNERSHIP_TEXTS.loadingName : (profile?.name ?? UNAVAILABLE_USER_NAME);

    return (
        <TransferOwnershipDialog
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
};

interface UserReportDialogProps {
    serverId: string;
    userId: string;
    serverName: string;
    onClose: () => void;
    onAccessLost: () => void;
}

// Mounted only while reporting, so the member's profile is asked for only then.
const UserReportDialog = ({ serverId, userId, serverName, onClose, onAccessLost }: UserReportDialogProps) => {
    const profile = usePublicProfiles([userId]).get(userId);
    return (
        <ReportDialog
            source={reportSource}
            target={{ type: 'user', serverId, userId }}
            targetName={profile?.name ?? UNAVAILABLE_USER_NAME}
            serverName={serverName}
            newClientReportId={newClientId}
            onClose={onClose}
            onAccessLost={onAccessLost}
        />
    );
};

// Second column of the layout: the selected server with its channels and roles.
export const ServerPanel = () => {
    const { serverId, channelId } = useParams();
    const reportsOpen = useMatch('/servers/:serverId/reports') !== null;
    const auditLogOpen = useMatch('/servers/:serverId/audit-log') !== null;
    const { user } = useAuth();
    const {
        server,
        loading: loadingServer,
        updateChannels,
        updateCategories,
        updateServer,
        reload: reloadServer,
    } = useCurrentServer();
    const navigate = useNavigate();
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

    // What the caller can do comes resolved from `community` (ADR-0011). Before it loads, nothing:
    // showing a button that then disappears is worse than showing it one render late.
    const permissions = server?.my_permissions ?? NONE;

    const { call } = useVoice();
    const callChannelId = call.status === 'connected' ? call.channel.id : null;
    const callParticipants = useVoiceCallParticipants(call.status === 'connected' ? call.participants : NO_PARTICIPANTS);
    // Who is in the other voice channels, without being in the call (SCRUM-54). Without VIEW_CHANNEL
    // the backend answers 403, so the hook gets no server and does not ask.
    const roster = useServerVoiceRoster(
        hasPermission(permissions, VIEW_CHANNEL) ? serverId : undefined,
        voiceService.getServerVoiceParticipants,
    );
    const rosterViews = useVoiceRosterViews(roster);
    // Any member may see it, like the member list: it does not ask for VIEW_CHANNEL (SCRUM-27).
    const presence = usePresence(serverId, presenceService.getServerPresence);
    // The channel of the call shows LiveKit's list: it is instant and has the mute and who is speaking
    // (W14 and S7). The rest show the roster of `chat`, which does not know who is speaking, only when
    // someone is in it. Another server does not list the call's channel.
    const renderBelowChannel = (channel: Channel) => {
        if (channel.id === callChannelId) return <VoiceCallParticipantList participants={callParticipants} />;
        const connected = rosterViews.get(channel.id);
        return connected?.length ? <VoiceParticipantList participants={connected} /> : null;
    };

    const loading = loadingServer || loadingRoles || loadingMembers;

    // The same bit bans and revokes (ADR-0011). Without it the hook does not even ask: the list of
    // bans is moderation data and the backend answers 403.
    const canBan = hasPermission(permissions, BAN_MEMBERS);
    const {
        bans,
        loading: loadingBans,
        error: bansError,
        removeBan,
        reload: reloadBans,
    } = useBans(serverId, canBan);

    // Leaving is not a permission but a condition: the owner cannot leave their own server, they
    // transfer it or delete it first. That is why this is still an ownership check and not a bit.
    const isOwner = !!user && server?.owner_id === user.id;
    // The owner who is the only member has nobody to transfer the server to, so "Abandonar" would
    // be a dead end (CA2 of "Abandonar servidor": transfer or delete first). Hidden while the
    // members load, so it does not flash.
    const offerLeave = !isOwner || (!loadingMembers && members.length > 1);
    const canManageServer = hasPermission(permissions, MANAGE_SERVER);
    const canModerateMembers = hasPermission(permissions, MODERATE_MEMBERS);
    // "Generar invitación": invita quien tiene CREATE_INVITE. El owner lo tiene siempre.
    const canInvite = hasPermission(permissions, CREATE_INVITE);

    // Only the owner transfers the ownership, whatever its permissions (SCRUM-35).
    const transfer = useOutgoingOwnershipTransfer({
        source: ownershipSource,
        dismissedRejections,
        serverId,
        isOwner,
    });

    // Who deletes a role (SCRUM-64): their own roles come from their row in the member list.
    const roleDeletionActor = useMemo<RoleDeletionActor>(
        () => ({ isOwner, permissions, roles: rolesOfMember(members, user?.id) }),
        [isOwner, permissions, members, user?.id],
    );
    const handleRoleDeleted = (roleId: string) => {
        removeRole(roleId);
        // The role also leaves the roles of every member that had it.
        reloadMembers();
    };
    const handleStale = () => {
        reloadRoles();
        reloadMembers();
    };
    useLiveRefresh({ resources: ['ownershipTransfers'], serverId, refresh: transfer.reload, enabled: isOwner });
    const [proposingTo, setProposingTo] = useState<string | null>(null);
    const [reportingUser, setReportingUser] = useState<string | null>(null);

    // Moderators see the reports and their counter (MODERATE_MEMBERS, which ADMINISTRATOR and the
    // owner include). Without it the hook asks for nothing and nothing is drawn.
    const canModerate = hasPermission(permissions, MODERATE_MEMBERS);
    const canViewAuditLog = hasPermission(permissions, VIEW_AUDIT_LOG);
    const reportSummary = useReportSummary({ source: reportSource, serverId, enabled: canModerate });
    useLiveRefresh({ resources: ['reports'], serverId, refresh: reportSummary.reload, enabled: canModerate });
    const membersRef = useRef<HTMLDivElement>(null);

    // The recipient left between opening the list and confirming: the list is out of date.
    const transferError = transfer.error?.kind;
    useEffect(() => {
        if (transferError === 'not-member') reloadMembers();
    }, [transferError, reloadMembers]);

    const pending = transfer.view.kind === 'pending';
    // Anyone can report another member; only the owner transfers the server.
    const renderMemberActions = (member: ServerMember) =>
        member.user_id === user?.id ? null : (
            <>
                <button
                    onClick={() => setReportingUser(member.user_id)}
                    className="p-1 rounded shrink-0"
                    style={{ color: '#8e9297' }}
                    title={REPORT_TEXTS.action}
                    aria-label={REPORT_TEXTS.action}
                    onMouseEnter={e => (e.currentTarget.style.color = '#faa61a')}
                    onMouseLeave={e => (e.currentTarget.style.color = '#8e9297')}
                >
                    <Flag size={13} />
                </button>
                {isOwner && (
                    <button
                        onClick={() => setProposingTo(member.user_id)}
                        disabled={pending}
                        className="p-1 rounded shrink-0"
                        style={{ color: '#8e9297', cursor: pending ? 'not-allowed' : 'pointer' }}
                        title={OWNERSHIP_TEXTS.transfer}
                        aria-label={OWNERSHIP_TEXTS.transfer}
                    >
                        <ArrowRightLeft size={13} />
                    </button>
                )}
            </>
        );

    return (
        <aside
            className="flex flex-col shrink-0 overflow-hidden"
            style={{ width: 240, background: '#2f3136' }}
        >
            <ServerHeader
                title={serverId ? (server?.name ?? '...') : 'Seleccioná un servidor'}
                badge={canModerate ? reportSummary.pendingGroups : null}
                badgeLabel={REPORT_TEXTS.pendingBadge(reportSummary.pendingGroups ?? 0)}
                bannerUrl={server?.banner_url}
                iconUrl={server?.avatar_url}
                actions={serverId && (
                    <>
                        {/* Any member chooses how the server notifies them (SCRUM-77, SCRUM-78). */}
                        {server && <ServerNotificationButton serverId={serverId} serverName={server.name} />}
                        {canInvite && <InviteButton serverId={serverId} />}
                        {canModerateMembers && (
                            <button
                                onClick={() => setShowBannedWords(true)}
                                title="Palabras baneadas"
                                aria-label="Administrar palabras baneadas"
                                className="transition-colors"
                                style={{ color: '#99aab5', cursor: 'pointer' }}
                            >
                                🚫
                            </button>
                        )}
                        {canManageServer && (
                            <button
                                onClick={() => setShowSettings(true)}
                                title="Configuración del servidor"
                                className="transition-colors"
                                style={{ color: '#99aab5' }}
                            >
                                ⚙
                            </button>
                        )}
                    </>
                )}
            />
            {showSettings && server && (
                <EditServerModal
                    server={server}
                    onClose={() => setShowSettings(false)}
                    onUpdated={updated => { updateServer(updated); setShowSettings(false); }}
                />
            )}
            {showBannedWords && canModerateMembers && serverId && (
                <BannedWordsModal
                    key={serverId}
                    serverId={serverId}
                    onClose={() => setShowBannedWords(false)}
                />
            )}

            <div className="flex-1 overflow-y-auto py-2">
                {loading && (
                    <p className="text-xs px-4 py-2" style={{ color: '#99aab5' }}>Cargando...</p>
                )}
                {serverId && !loading && !hasPermission(permissions, VIEW_CHANNEL) && (
                    // La lista llega vacía porque `community` no manda los
                    // canales sin VIEW_CHANNEL. Sin este texto, la pantalla no
                    // explica nada.
                    <p className="text-xs px-4 py-2" style={{ color: '#99aab5' }}>
                        {PERMISSION_COPY.noViewChannel}
                    </p>
                )}
                {serverId && !loading && (
                    <>
                        {hasPermission(permissions, VIEW_CHANNEL) && (
                            <ChannelList
                                serverId={serverId}
                                channels={server?.channels ?? []}
                                categories={server?.categories ?? []}
                                activeChannelId={channelId}
                                canManage={hasPermission(permissions, MANAGE_CHANNELS)}
                                onChannelsChange={updateChannels}
                                onCategoriesChange={updateCategories}
                                renderBelowChannel={renderBelowChannel}
                            />
                        )}
                        <RolesSection
                            serverId={serverId}
                            roles={roles}
                            members={members}
                            ownerId={server?.owner_id}
                            canManage={hasPermission(permissions, MANAGE_ROLES)}
                            onRoleCreated={addRole}
                            onRoleUpdated={updateRole}
                            actor={roleDeletionActor}
                            onRoleDeleted={handleRoleDeleted}
                            onRolesReloaded={replaceRoles}
                            onServerGone={() => navigate('/')}
                            onRolesReordered={reordered => {
                                replaceRoles(reordered);
                                // The roles of every member come ordered by position, and with
                                // them who is above whom.
                                reloadMembers();
                            }}
                        />
                        <div ref={membersRef}>
                            <OutgoingTransferNotice
                                view={transfer.view}
                                busy={transfer.busy === 'cancelling'}
                                onCancel={() => void transfer.cancel()}
                                onDismissRejection={transfer.dismissRejection}
                            />
                            <MembersSection
                                serverId={serverId}
                                members={members}
                                presence={presence}
                                roles={roles}
                                ownerId={server?.owner_id}
                                canManage={hasPermission(permissions, MANAGE_ROLES)}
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
                                onStale={handleStale}
                                actor={roleDeletionActor}
                            />
                        </div>
                        {/* Not part of the panel's `loading`: the bans only start loading once the
                            server says the caller has the bit, and hiding every section a second
                            time would blink the panel. The section waits on its own instead. */}
                        {(canModerate || canViewAuditLog) && (
                            <ModerationSection>
                                {canModerate && (
                                    <ReportsNavSection
                                        serverId={serverId}
                                        pendingGroups={reportSummary.pendingGroups}
                                        active={reportsOpen}
                                    />
                                )}
                                {canViewAuditLog && <AuditLogNavLink serverId={serverId} active={auditLogOpen} />}
                            </ModerationSection>
                        )}
                        {canBan && !loadingBans && (
                            <BansSection
                                serverId={serverId}
                                bans={bans}
                                error={bansError}
                                onBanRevoked={removeBan}
                            />
                        )}
                    </>
                )}
            </div>

            {serverId && offerLeave && (
                <LeaveServerButton
                    serverId={serverId}
                    isOwner={isOwner}
                    pendingTransferTo={transfer.view.kind === 'pending' ? transfer.view.toName : null}
                    onTransferRequested={() => membersRef.current?.scrollIntoView?.({ behavior: 'smooth' })}
                />
            )}

            {serverId && isOwner && (
                <div
                    className="flex items-center px-3 py-2"
                    style={{ borderTop: offerLeave ? 'none' : '1px solid #202225', background: '#292b2f' }}
                >
                    <button
                        onClick={() => setShowDeleteServer(true)}
                        className="flex items-center gap-2 text-xs px-2 py-1 rounded w-full transition-colors"
                        style={{ color: '#ed4245' }}
                        onMouseEnter={e => (e.currentTarget.style.background = 'rgba(237,66,69,0.1)')}
                        onMouseLeave={e => (e.currentTarget.style.background = 'transparent')}
                    >
                        🗑 Eliminar servidor
                    </button>
                </div>
            )}

            {showDeleteServer && serverId && server && (
                <DeleteServerModal
                    serverId={serverId}
                    serverName={server.name}
                    onClose={() => setShowDeleteServer(false)}
                />
            )}

            {serverId && reportingUser && (
                <UserReportDialog
                    serverId={serverId}
                    userId={reportingUser}
                    serverName={server?.name ?? ''}
                    onClose={() => setReportingUser(null)}
                    onAccessLost={reloadServer}
                />
            )}

            {serverId && proposingTo && (
                <ProposeDialog
                    toUserId={proposingTo}
                    serverName={server?.name ?? ''}
                    transfer={transfer}
                    onClose={() => setProposingTo(null)}
                />
            )}
        </aside>
    );
};
