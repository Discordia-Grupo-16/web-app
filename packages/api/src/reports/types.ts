import type { MessageAttachment } from '../messages/types';

/** What is reported: a message or a member (ADR-0021). */
export type ReportTargetType = 'message' | 'user';

/** Body of `POST /servers/{serverId}/reports`. */
export interface CreateReportRequest {
    targetType: ReportTargetType;
    targetId: string;
    /** The message's channel. Required for a message; absent for a user. */
    channelId?: string;
    reason: string;
    /** Generated once per form and reused on every retry. */
    clientReportId: string;
}

/** A report as its reporter sees it. */
export interface Report {
    id: string;
    serverId: string;
    targetType: ReportTargetType;
    targetId: string;
    channelId: string | null;
    reason: string;
    status: 'pending' | 'reviewed';
    createdAt: string;
}

export interface ReportResponse {
    data: Report;
}

export interface MyPendingReportResponse {
    data: { pending: boolean };
}

/** A pending report inside a group. The reporter's name comes from identity. */
export interface ReportEntry {
    id: string;
    reporterId: string;
    reason: string;
    createdAt: string;
}

/**
 * The pending reports on the same message or user. For a message, its author
 * and content are not here: they are in chat's snapshots, one per report.
 */
export interface ReportGroup {
    targetType: ReportTargetType;
    targetId: string;
    channelId: string | null;
    count: number;
    /** The newest pending report. It is the `upTo` of the review. */
    lastReportedAt: string;
    reports: ReportEntry[];
}

export interface ReportGroupPage {
    data: ReportGroup[];
    meta: { nextCursor: string | null };
}

export interface ReportSummaryResponse {
    data: { pendingGroups: number };
}

/**
 * The reported message as chat had it when it processed the report.
 * `invalid`: the message did not exist, was in another channel or was the
 * reporter's own; it carries no author, content or dates.
 */
export interface ReportSnapshot {
    reportId: string;
    messageId: string;
    channelId: string;
    status: 'captured' | 'invalid';
    authorId: string | null;
    content: string | null;
    /**
     * The message's attachments: their Cloudinary URL, name and type, not the files (SCRUM-48). A
     * message can be only an attachment. Empty when it had none, or invalid.
     */
    attachments: MessageAttachment[];
    createdAt: string | null;
    /** The last edit at capture time; null: never edited. Same value, same version. */
    editedAt: string | null;
    /** Not null when the message was already deleted when captured. */
    deletedAt: string | null;
}

export interface ReportSnapshotsResponse {
    data: ReportSnapshot[];
}
