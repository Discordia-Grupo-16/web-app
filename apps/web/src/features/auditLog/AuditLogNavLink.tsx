import { Link } from 'react-router-dom';
import { ScrollText } from 'lucide-react';
import { AUDIT_LOG_TEXTS } from '@discordia/core';

interface AuditLogNavLinkProps {
    serverId: string;
    /** The audit log is open. */
    active: boolean;
}

/** The "Registro de auditoría" link of the "Moderación" section. Only drawn with VIEW_AUDIT_LOG. */
export const AuditLogNavLink = ({ serverId, active }: AuditLogNavLinkProps) => (
    <Link
        to={`/servers/${serverId}/audit-log`}
        aria-current={active ? 'page' : undefined}
        className="flex items-center gap-2 text-sm px-2 py-1.5 mx-1 rounded"
        style={{ color: active ? '#fff' : '#8e9297', background: active ? '#42464d' : 'transparent' }}
    >
        <ScrollText size={14} aria-hidden="true" />
        <span className="flex-1">{AUDIT_LOG_TEXTS.navItem}</span>
    </Link>
);
