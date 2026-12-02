import type { AxiosInstance } from 'axios';
import type {
    CreateReportRequest,
    MyPendingReportResponse,
    Report,
    ReportGroupPage,
    ReportResponse,
    ReportSnapshot,
    ReportSnapshotsResponse,
    ReportSummaryResponse,
    ReportTargetType,
} from './types';

const serverPath = (serverId: string) => `/api/v1/servers/${serverId}`;

/**
 * Reports on a message or a user (ADR-0020). The reports live in community;
 * the copies of the reported messages, in chat. Every permission is decided by
 * the services: any member reports, only moderators list, count and review.
 */
export const createReportsService = (apiClient: AxiosInstance) => ({
    /** Whether the caller already has a pending report on that message or user. */
    hasPendingReport: (serverId: string, targetType: ReportTargetType, targetId: string): Promise<boolean> =>
        apiClient
            .get<MyPendingReportResponse>(`${serverPath(serverId)}/reports/mine`, { params: { targetType, targetId } })
            .then(r => r.data.data.pending),

    /** 201 with the new report, 200 with the stored one on a retry, 409 if one is pending. */
    createReport: (serverId: string, request: CreateReportRequest): Promise<Report> =>
        apiClient.post<ReportResponse>(`${serverPath(serverId)}/reports`, request).then(r => r.data.data),

    /** A page of pending groups. `cursor` undefined: the first page. */
    listReportGroups: (serverId: string, cursor?: string): Promise<ReportGroupPage> =>
        apiClient
            .get<ReportGroupPage>(`${serverPath(serverId)}/report-groups`, {
                params: cursor ? { before: cursor } : undefined,
            })
            .then(r => r.data),

    /** How many groups are pending: the moderators' counter. */
    getPendingGroupCount: (serverId: string): Promise<number> =>
        apiClient
            .get<ReportSummaryResponse>(`${serverPath(serverId)}/report-summary`)
            .then(r => r.data.data.pendingGroups),

    /** Reviews the group's pending reports created up to `upTo`, the card's newest. */
    reviewReportGroup: (serverId: string, targetType: ReportTargetType, targetId: string, upTo: string): Promise<void> =>
        apiClient
            .post(`${serverPath(serverId)}/report-reviews`, { targetType, targetId, upTo })
            .then(() => undefined),

    /** From chat. A report whose snapshot was not saved yet simply does not come back. */
    getReportSnapshots: (serverId: string, messageIds: string[]): Promise<ReportSnapshot[]> =>
        apiClient
            .get<ReportSnapshotsResponse>(`${serverPath(serverId)}/report-snapshots`, {
                params: { messageIds: messageIds.join(',') },
            })
            .then(r => r.data.data),
});
