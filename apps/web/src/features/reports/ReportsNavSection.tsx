import { Link } from 'react-router-dom';
import { Flag } from 'lucide-react';
import { REPORT_TEXTS } from '@discordia/core';

interface ReportsNavSectionProps {
    serverId: string;
    /** null while unknown. */
    pendingGroups: number | null;
    /** The reports view is open. */
    active: boolean;
}

/** The "Reportes" link of the "Moderación" section, with its counter. Only drawn for moderators. */
export const ReportsNavSection = ({ serverId, pendingGroups, active }: ReportsNavSectionProps) => (
    <Link
        to={`/servers/${serverId}/reports`}
        aria-current={active ? 'page' : undefined}
        className="flex items-center gap-2 text-sm px-2 py-1.5 mx-1 rounded"
        style={{ color: active ? '#fff' : '#8e9297', background: active ? '#42464d' : 'transparent' }}
    >
        <Flag size={14} aria-hidden="true" />
        <span className="flex-1">{REPORT_TEXTS.pendingItem}</span>
        {!!pendingGroups && pendingGroups > 0 && (
            <span
                aria-label={REPORT_TEXTS.pendingBadge(pendingGroups)}
                className="rounded-full px-1.5 text-xs font-bold text-white"
                style={{ background: '#ed4245', minWidth: 20, textAlign: 'center' }}
            >
                {pendingGroups}
            </span>
        )}
    </Link>
);
