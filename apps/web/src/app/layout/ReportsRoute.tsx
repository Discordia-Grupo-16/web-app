import { useMemo } from 'react';
import { useParams } from 'react-router-dom';
import { MODERATE_MEMBERS, NONE, REPORT_TEXTS, hasPermission, useReportGroups } from '@discordia/core';
import { ReportsPage } from '@/features/reports';
import { useRoles } from '@/features/roles';
import { useCurrentServer } from '@/features/servers';
import { reportSource } from '@/shared/api';
import { useLiveRefresh } from '@/shared/hooks/useLiveRefresh';

// The moderators' view of pending reports, in place of the chat (Reportar mensaje o usuario). Losing
// MODERATE_MEMBERS with it open hides the list: the permission notice reloads the server.
export const ReportsRoute = () => {
    const { serverId } = useParams();
    const { server } = useCurrentServer();
    const canModerate = server !== null && hasPermission(server?.my_permissions ?? NONE, MODERATE_MEMBERS);
    const reports = useReportGroups({ source: reportSource, serverId, enabled: canModerate });
    // For the role mentions in the reported messages.
    const { roles } = useRoles(canModerate ? serverId : undefined);
    useLiveRefresh({ resources: ['reports'], serverId, refresh: reports.reload, enabled: canModerate });

    const channelNames = useMemo(
        () => new Map((server?.channels ?? []).map(channel => [channel.id, channel.name])),
        [server?.channels],
    );

    if (server === null) return null;
    if (!canModerate) {
        return (
            <div className="text-center select-none" style={{ color: '#99aab5' }}>
                <p className="text-sm">{REPORT_TEXTS.forbidden}</p>
            </div>
        );
    }
    return <ReportsPage reports={reports} channelNames={channelNames} roles={roles} />;
};
