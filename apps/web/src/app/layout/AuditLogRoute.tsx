import { useParams, useNavigate } from 'react-router-dom';
import { AUDIT_LOG_TEXTS, NONE, VIEW_AUDIT_LOG, hasPermission, useAuditLog } from '@discordia/core';
import { AuditLogPage } from '@/features/auditLog';
import { useCurrentServer } from '@/features/servers';
import { auditLogSource } from '@/shared/api';
import { useLiveRefresh } from '@/shared/hooks/useLiveRefresh';

// The moderation audit log of a server, in place of the chat. Losing VIEW_AUDIT_LOG with it open
// hides it: the permission notice reloads the server, and a 403 reloads it too.
export const AuditLogRoute = () => {
    const { serverId } = useParams();
    const navigate = useNavigate();
    const { server, reload } = useCurrentServer();
    const canView = server !== null && hasPermission(server?.my_permissions ?? NONE, VIEW_AUDIT_LOG);
    const log = useAuditLog({
        source: auditLogSource,
        serverId,
        enabled: canView,
        onAccessLost: reload,
        onServerGone: () => navigate('/'),
    });
    useLiveRefresh({ resources: ['auditLog'], serverId, refresh: log.refresh, enabled: canView });

    if (server === null) return null;
    if (!canView) {
        return (
            <div className="text-center select-none" style={{ color: '#99aab5' }}>
                <p className="text-sm">{AUDIT_LOG_TEXTS.forbidden}</p>
            </div>
        );
    }
    return <AuditLogPage log={log} />;
};
