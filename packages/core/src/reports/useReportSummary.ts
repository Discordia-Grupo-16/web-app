import { useCallback, useEffect, useRef, useState } from 'react';
import type { ReportSummary, UseReportListOptions } from './types';

/**
 * The moderators' counter of pending groups (Reportar mensaje o usuario). Asks for nothing unless
 * the caller has MODERATE_MEMBERS: `enabled` comes from `my_permissions`. A 403 hides it, and a
 * failure keeps the last number until the next notice or the backup refresh.
 */
export const useReportSummary = ({ source, serverId, enabled }: UseReportListOptions): ReportSummary => {
    const [pendingGroups, setPendingGroups] = useState<number | null>(null);
    // Only the newest request may write: an old answer must not undo a newer one.
    const generation = useRef(0);

    const load = useCallback(async () => {
        const mine = ++generation.current;
        if (!enabled || !serverId) {
            setPendingGroups(null);
            return;
        }
        try {
            const count = await source.getPendingGroupCount(serverId);
            if (mine === generation.current) setPendingGroups(count);
        } catch (error) {
            const status = (error as { response?: { status?: number } } | null)?.response?.status;
            if (mine === generation.current && (status === 403 || status === 404)) setPendingGroups(null);
        }
    }, [source, serverId, enabled]);

    useEffect(() => {
        void load();
    }, [load]);

    const reload = useCallback(() => {
        void load();
    }, [load]);

    return { pendingGroups: enabled ? pendingGroups : null, reload };
};
